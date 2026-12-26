// Everything that reaches into Webernetes beyond its public API lives here,
// so an upgrade that moves things breaks in one place (and in the tests).
//
// 1. Container termination reasons. The simulated runtime reports an exit
//    code but no reason; containerd reports "Completed" (exit 0), "Error"
//    (non-zero) or "OOMKilled". We wrap each node's runtime.containerStatus.
// 2. Logs. Webernetes keeps a process's stdout/stderr but has no logs API.
//    We wrap runtime.createProcess and keep the main process's output per
//    container, interleaved and time-stamped, so `kubectl logs --previous`
//    works after the container is gone.
// 3. ConfigMaps and Secrets. Not in Webernetes. We store them per cluster
//    and wrap each kubelet's makeEnvironmentVariables to resolve
//    configMapKeyRef, secretKeyRef and envFrom.
// 4. Node capacity and the scheduler (further down): the scheduler image is wrapped where the
//    cluster's registry makes it, and its bindPod is replaced.

import { Cluster } from "@ngrok/webernetes";
import { isOOMKilled } from "./oom.js";
import { courseImages, noteCaller, imageEnv, bindIngresses, TRAEFIK_IMAGE, TRAEFIK_VERSION, INGRESS_CLASS } from "./images.js";
import { createMemoryFs } from "./vfs.js";
import { podResources, milliCpu, memoryBytes } from "./quantity.js";

const installed = new WeakSet();
const stores = new WeakMap();
const logArchives = new WeakMap();

// Lets native promise chains inside the simulator run between clock steps.
export function settle() {
  if (typeof setImmediate === "function") return new Promise((r) => setImmediate(r));
  return new Promise((r) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      r();
    };
    ch.port2.postMessage(0);
  });
}

// Moves simulated time forward by `ms`. With the clock paused this steps it
// (fast: minutes of cluster time in well under a second); with the clock
// running it simply waits.
export async function advance(cluster, ms, { stepMs = 100 } = {}) {
  if (!cluster.isPaused()) {
    await new Promise((r) => cluster.clock.setTimeout(r, ms));
    return;
  }
  let left = ms;
  while (left > 0) {
    const step = Math.min(stepMs, left);
    cluster.clock.step(step);
    left -= step;
    for (let i = 0; i < 4; i++) await settle();
  }
}

export function getStore(cluster) {
  let s = stores.get(cluster);
  if (!s) {
    // ingresses: the objects; ingressController: set when the cluster was made with its
    // controller (createSimulation({ ingress: true })), with the moment its class was created
    s = { configmaps: new Map(), secrets: new Map(), ingresses: new Map(), ingressController: null, uid: 0, rv: 0 };
    stores.set(cluster, s);
    bindIngresses(cluster.network, s.ingresses);
  }
  return s;
}

function archiveFor(cluster) {
  let a = logArchives.get(cluster);
  if (!a) {
    a = new Map();
    logArchives.set(cluster, a);
  }
  return a;
}

// Log entries of a container by its runtime id ("node-1-container-7").
export function containerLog(cluster, containerId) {
  return archiveFor(cluster).get(containerId);
}

export function installCompat(cluster) {
  if (installed.has(cluster)) return;
  installed.add(cluster);
  installScheduler(cluster);
  installNodeCapacity(cluster);
  const archive = archiveFor(cluster);
  // The caller's address of every request, for nginx's access log (see images.js).
  const network = cluster.network;
  // An address with no port written is port 80 (443 for https). Webernetes 0.6.1 refuses such a
  // request unless it goes to a Service with exactly one port, and `new URL("http://10.0.0.9:80/")`
  // drops the default port, so every probe of port 80 and every request to a pod's own address
  // was "connection refused".
  if (network?.parseTargetPort) {
    const origPort = network.parseTargetPort.bind(network);
    network.parseTargetPort = (url, service) => {
      // …and a Service with several ports (traefik's 80 and 443) answered "connection refused"
      // to an address without a port: Webernetes guesses the port only when there is one.
      if (!url.port && (!service || (service.spec?.ports ?? []).length !== 1)) return url.protocol === "https:" ? 443 : 80;
      return origPort(url, service);
    };
  }
  network?.on?.("request", (ev) => {
    const id = ev.request?.header?.["X-Webernetes-Request-Id"]?.[0];
    const origin = ev.chain?.[0];
    if (id === undefined || !origin) return;
    const res = origin.resource;
    let ip;
    if (ev.request?.header?.["X-Webernetes-Health-Check"]) {
      // a probe is the kubelet calling from the pod's node, not the pod calling itself
      const node = res?.spec?.nodeName;
      for (const [addr, names] of network.nodeNamesByIp ?? []) if (names === node || names?.has?.(node)) ip ??= addr;
    }
    if (ip === undefined && origin.type === "pod") {
      const uid = res?.metadata?.uid;
      for (const sb of network.podsBySandboxId?.values?.() ?? []) if (sb.uid === uid) ip = sb.ip;
      ip ??= res?.status?.podIP;
    } else if (origin.type === "node") {
      ip = (res?.status?.addresses ?? []).find((a) => a.type === "InternalIP")?.address;
    }
    if (ip) noteCaller(network, id, ip);
  });
  for (const server of cluster.servers) {
    const rt = server.runtime;

    const origStatus = rt.containerStatus.bind(rt);
    rt.containerStatus = async (...args) => {
      const result = await origStatus(...args);
      const status = result?.[0]?.status;
      if (status && status.state === "Exited" && status.reason === undefined) {
        const instance = rt.containers?.get?.(status.id);
        if (isOOMKilled(instance)) status.reason = "OOMKilled";
        else status.reason = status.exitCode === 0 ? "Completed" : "Error";
      }
      return result;
    };

    const origCreate = rt.createProcess.bind(rt);
    rt.createProcess = (container, ...rest) => {
      const proc = origCreate(container, ...rest);
      // The first process of a container is its main process; later ones
      // are exec'd (probes, kubectl exec) and do not go to the log.
      if (!archive.has(container.id)) {
        const entry = { entries: [], containerName: container.name };
        archive.set(container.id, entry);
        const out = proc.writeStdout.bind(proc);
        const err = proc.writeStderr.bind(proc);
        proc.writeStdout = (chunk) => {
          entry.entries.push({ stream: "stdout", text: String(chunk), t: cluster.clock.nowMs() });
          out(chunk);
        };
        proc.writeStderr = (chunk) => {
          entry.entries.push({ stream: "stderr", text: String(chunk), t: cluster.clock.nowMs() });
          err(chunk);
        };
      }
      return proc;
    };

    const kubelet = server.kubelet;
    // An HTTP probe that cannot connect: Go's client puts the request first,
    // `Get "http://10.42.0.9:8080/": dial tcp 10.42.0.9:8080: connect: connection refused`
    // (k3s v1.34.1, 26 Dec 2026). Webernetes gives only the part after the colon.
    const http = kubelet.probeManager?.prober?.http;
    if (http?.probe && !http.__getPrefix) {
      http.__getPrefix = true;
      const origProbe = http.probe.bind(http);
      http.probe = async (origin, req, timeoutMs) => {
        const r = await origProbe(origin, req, timeoutMs);
        if (r?.[0] === "failure" && /^dial tcp /.test(String(r[1])) && req?.url) {
          const u = String(req.url.href ?? req.url);
          return [r[0], `Get "${u}": ${r[1]}`, ...r.slice(2)];
        }
        return r;
      };
    }
    // The back-off in a waiting container's message is a Go duration, "back-off 40s restarting
    // failed container=api …" (k3s v1.34.1, 26 Dec 2026); Webernetes writes milliseconds.
    const crm = kubelet.containerRuntime;
    if (crm?.doBackOff && !crm.__goBackoff) {
      crm.__goBackoff = true;
      const origBackOff = crm.doBackOff.bind(crm);
      crm.doBackOff = async (...args) => {
        const r = await origBackOff(...args);
        if (typeof r?.[1] === "string") r[1] = r[1].replace(/^back-off (\d+)ms /, (_, ms) => `back-off ${goDuration(Number(ms))} `);
        return r;
      };
    }
    const origEnv = kubelet.makeEnvironmentVariables.bind(kubelet);
    kubelet.makeEnvironmentVariables = async (ctx, pod, container, ...rest) => {
      const [envs, err] = await origEnv(ctx, pod, container, ...rest);
      if (err) return [envs, err];
      return resolveConfigEnv(cluster, pod, container, envs);
    };
  }
}

function decodeBase64(s) {
  if (typeof atob === "function") {
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(s, "base64").toString("utf8");
}

// What a process in the container sees, in the order `env` prints it on a real node (containerd,
// k3s v1.34.1, 18 Dec 2026): PATH and HOSTNAME, the image's own ENV, what the pod spec asks for
// (envFrom, then env), the Service variables, HOME. On a real node the KUBERNETES_* lines and the
// keys of one envFrom source come out in a different order from pod to pod (Go map order); here
// the order is fixed.
function resolveConfigEnv(cluster, pod, container, envs) {
  const ns = pod.metadata?.namespace ?? "default";
  const store = getStore(cluster);
  const declared = new Set((container.env ?? []).map((e) => e.name));
  const given = new Map(envs.map((e) => [e.name, e.value]));
  const lookup = (kind, name) => {
    const obj = (kind === "configmap" ? store.configmaps : store.secrets).get(`${ns}/${name}`);
    if (!obj) return undefined;
    if (kind === "configmap") return { ...(obj.data ?? {}) };
    const out = {};
    for (const [k, v] of Object.entries(obj.data ?? {})) out[k] = decodeBase64(v);
    return out;
  };
  const fromSpec = new Map();
  // envFrom first; explicit env wins, as in the kubelet.
  for (const src of container.envFrom ?? []) {
    const ref = src.configMapRef ? ["configmap", src.configMapRef] : src.secretRef ? ["secret", src.secretRef] : null;
    if (!ref) continue;
    const data = lookup(ref[0], ref[1].name);
    if (!data) {
      if (ref[1].optional) continue;
      return [[], new Error(`${ref[0]} "${ref[1].name}" not found`)];
    }
    for (const k of Object.keys(data).sort()) fromSpec.set((src.prefix ?? "") + k, data[k]);
  }
  for (const e of container.env ?? []) {
    const vf = e.valueFrom;
    const ref = vf?.configMapKeyRef ? ["configmap", vf.configMapKeyRef] : vf?.secretKeyRef ? ["secret", vf.secretKeyRef] : null;
    if (!ref) {
      fromSpec.delete(e.name);
      fromSpec.set(e.name, given.get(e.name) ?? e.value ?? "");
      continue;
    }
    const data = lookup(ref[0], ref[1].name);
    if (!data) {
      // optional: the variable is simply not set
      if (ref[1].optional) continue;
      return [[], new Error(`${ref[0]} "${ref[1].name}" not found`)];
    }
    if (!(ref[1].key in data)) {
      if (ref[1].optional) continue;
      return [[], new Error(`couldn't find key ${ref[1].key} in ${ref[0] === "configmap" ? "ConfigMap" : "Secret"} ${ns}/${ref[1].name}`)];
    }
    fromSpec.delete(e.name);
    fromSpec.set(e.name, data[ref[1].key]);
  }
  const out = new Map();
  out.set("PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin");
  out.set("HOSTNAME", pod.spec?.hostname ?? pod.metadata?.name ?? "");
  for (const [k, v] of imageEnv(container.image)) out.set(k, v);
  for (const [k, v] of fromSpec) {
    out.delete(k);
    out.set(k, v);
  }
  // the Service variables: whatever Webernetes made that the pod spec did not name
  for (const [k, v] of given) if (!declared.has(k) && !out.has(k)) out.set(k, v);
  if (!out.has("HOME")) out.set("HOME", "/root");
  return [[...out].map(([name, value]) => ({ name, value })), undefined];
}

// 4. Node capacity and a scheduler that reads it. Webernetes gives a node no capacity and binds a
//    pod to the node with the fewest pods, whatever it asks for. Here every node is the machine
//    the captures were made on (2 CPUs, 3987348Ki of memory, 110 pods; k3s v1.34.1, 20 Dec 2026),
//    and a pod is bound only to a node whose allocatable minus the requests already on it covers
//    the pod's own requests. Otherwise it stays Pending with the scheduler's real sentence.
export const NODE_CAPACITY = { cpu: "2", "ephemeral-storage": "63911928Ki", "hugepages-1Gi": "0", "hugepages-2Mi": "0", memory: "3987348Ki", pods: "110" };
export const NODE_ALLOCATABLE = { ...NODE_CAPACITY, "ephemeral-storage": "62173523510" };

export function nodeAllocatable(node) {
  const a = node?.status?.allocatable ?? NODE_ALLOCATABLE;
  return { cpu: milliCpu(a.cpu), memory: memoryBytes(a.memory) };
}

const holdsResources = (pod) => !!pod.spec?.nodeName && pod.status?.phase !== "Succeeded" && pod.status?.phase !== "Failed";

// "0/3 nodes are available: 3 Insufficient memory. no new claims to deallocate, preemption: 0/3
// nodes are available: 3 Preemption is not helpful for scheduling." A request above what the node
// has at all cannot be helped by evicting anybody; one that only the other pods stand in the way
// of finds "No preemption victims", because no pod here has a lower priority.
export function unschedulableMessage(verdicts) {
  const total = verdicts.length;
  const count = (list) => {
    const m = new Map();
    for (const r of list) m.set(r, (m.get(r) ?? 0) + 1);
    return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([r, n]) => `${n} ${r}`).join(", ");
  };
  const reasons = count(verdicts.flatMap((v) => v.reasons));
  const preemption = count(verdicts.map((v) => (v.never ? "Preemption is not helpful for scheduling" : "No preemption victims found for incoming pod")));
  return `0/${total} nodes are available: ${reasons}. no new claims to deallocate, preemption: 0/${total} nodes are available: ${preemption}.`;
}

function installScheduler(cluster) {
  const registry = cluster.imageRegistry;
  const ref = "webernetes/kube-scheduler:1.0";
  const make = registry?.images?.get?.(ref);
  if (!make) return;
  registry.images.set(ref, () => {
    const s = make();
    const reserved = new Map(); // node -> { cpu, memory } of bindings on their way
    const fits = async (ctx, pod) => {
      const want = podResources(pod);
      const nodes = (await ctx.api.corev1.listNode()).items;
      const pods = (await ctx.api.corev1.listPodForAllNamespaces()).items;
      const verdicts = [];
      const free = [];
      for (const node of nodes) {
        const name = node.metadata?.name;
        const alloc = nodeAllocatable(node);
        const used = { cpu: reserved.get(name)?.cpu ?? 0, memory: reserved.get(name)?.memory ?? 0 };
        let count = 0;
        for (const p of pods) {
          if (p.spec?.nodeName !== name || !holdsResources(p)) continue;
          const r = podResources(p);
          used.cpu += r.cpuRequest;
          used.memory += r.memoryRequest;
          if ((p.metadata?.namespace ?? "default") !== "kube-system" && !p.metadata?.deletionTimestamp) count++;
        }
        const reasons = [];
        if (want.cpuRequest > alloc.cpu - used.cpu) reasons.push("Insufficient cpu");
        if (want.memoryRequest > alloc.memory - used.memory) reasons.push("Insufficient memory");
        if (reasons.length) verdicts.push({ reasons, never: want.cpuRequest > alloc.cpu || want.memoryRequest > alloc.memory });
        else free.push({ name, count: count + (reserved.get(name)?.n ?? 0) });
      }
      // among the nodes with room: the one with the fewest pods, as Webernetes does
      free.sort((a, b) => a.count - b.count);
      return { node: free[0]?.name, verdicts, want };
    };
    s.bindPod = async (ctx, first) => {
      const name = first.metadata?.name ?? "";
      const namespace = first.metadata?.namespace ?? "default";
      let uid = first.metadata?.uid;
      let told = -Infinity;
      for (;;) {
        let pod;
        try {
          pod = await ctx.api.corev1.readNamespacedPod({ name, namespace });
        } catch {
          return; // deleted while it waited
        }
        if (pod.spec?.nodeName) return;
        if (pod.metadata?.deletionTimestamp) {
          // deleted before any node took it (a ReplicaSet scaled down, say): nobody else will finish that
          await ctx.api.corev1.deleteNamespacedPod({ name, namespace, gracePeriodSeconds: 0 }).catch(() => undefined);
          return;
        }
        if (pod.metadata?.uid !== uid) {
          // deleted and made again under the same name while this loop slept
          uid = pod.metadata?.uid;
          told = -Infinity;
        }
        const chosen = await s.schedulingLock.withLock(async () => {
          const r = await fits(ctx, pod);
          if (r.node) {
            const cur = reserved.get(r.node) ?? { cpu: 0, memory: 0, n: 0 };
            reserved.set(r.node, { cpu: cur.cpu + r.want.cpuRequest, memory: cur.memory + r.want.memoryRequest, n: cur.n + 1 });
          }
          return r;
        });
        if (chosen.node) {
          let bound;
          try {
            await ctx.api.corev1.createNamespacedPodBinding({
              name,
              namespace,
              body: { apiVersion: "v1", kind: "Binding", metadata: { name, namespace }, target: { apiVersion: "v1", kind: "Node", name: chosen.node } },
            });
            bound = await ctx.api.corev1.readNamespacedPod({ name, namespace });
          } catch {
            // gone, or bound by somebody else: read it again
          } finally {
            const cur = reserved.get(chosen.node);
            if (cur) reserved.set(chosen.node, { cpu: cur.cpu - chosen.want.cpuRequest, memory: cur.memory - chosen.want.memoryRequest, n: cur.n - 1 });
          }
          if (bound?.spec?.nodeName) {
            await s.events?.event(bound, "Normal", "Scheduled", `Successfully assigned ${namespace}/${name} to ${chosen.node}`);
            return;
          }
          continue;
        }
        // No node has room. Say so once, and again every five minutes (the scheduler's own flush
        // of its unschedulable queue); look again every second, so the pod starts when room appears.
        const nowMs = cluster.clock.nowMs();
        if (nowMs - told >= 300_000) {
          told = nowMs;
          const message = unschedulableMessage(chosen.verdicts);
          try {
            const status = { ...(pod.status ?? {}), phase: "Pending", conditions: [{ type: "PodScheduled", status: "False", reason: "Unschedulable", message, lastProbeTime: null, lastTransitionTime: new Date(nowMs).toISOString().replace(/\.\d+Z$/, "Z") }] };
            await ctx.api.corev1.replaceNamespacedPodStatus({ name, namespace, body: { ...pod, status } });
          } catch {
            // the status is for show; the event below says the same
          }
          await s.events?.event(pod, "Warning", "FailedScheduling", message);
        }
        await ctx.sleep(1000);
      }
    };
    return s;
  });
}

function installNodeCapacity(cluster) {
  const set = (node) => {
    if (!node) return;
    node.status ??= {};
    node.status.capacity = { ...NODE_CAPACITY };
    node.status.allocatable = { ...NODE_ALLOCATABLE };
  };
  for (const server of cluster.servers) {
    // the Node object the cluster registers at boot, and every later status update by the kubelet
    set(server.node);
    const funcs = server.kubelet?.setNodeStatusFuncs;
    if (Array.isArray(funcs)) {
      funcs.push(async (_ctx, node) => {
        set(node);
        return undefined;
      });
    }
  }
}

// Every cluster has a Service named kubernetes in default: the API server, the first address of
// the Service range, port 443, no selector, with one EndpointSlice the API server writes itself
// (k3s v1.34.1: `kubernetes ClusterIP 10.43.0.1 <none> 443/TCP`, slice `kubernetes IPv4 6443 <node>`).
// Webernetes does not make it, so it is made here, before anything else takes the first address.
export async function createKubernetesService(cluster) {
  const api = cluster.api;
  try {
    await api.corev1.readNamespacedService({ namespace: "default", name: "kubernetes" });
    return;
  } catch {
    // not there yet
  }
  // Names and addresses in this cluster come from one seeded generator, and the first pod of
  // `create deployment web` must keep the name it had before this Service existed. So these two
  // objects bring their own uids and draw nothing from the generator (putting the generator back
  // afterwards is not an option: it would hand the same uid to the next object).
  await makeKubernetesService(cluster, api);
}

async function makeKubernetesService(cluster, api) {
  await api.corev1.createNamespacedService({
    namespace: "default",
    body: {
      apiVersion: "v1",
      kind: "Service",
      metadata: { name: "kubernetes", namespace: "default", uid: "kubernetes00000000000svc", labels: { component: "apiserver", provider: "kubernetes" } },
      spec: { type: "ClusterIP", ports: [{ name: "https", port: 443, protocol: "TCP", targetPort: 6443 }], sessionAffinity: "None", internalTrafficPolicy: "Cluster", ipFamilies: ["IPv4"], ipFamilyPolicy: "SingleStack" },
    },
  });
  const nodes = (await api.corev1.listNode({})).items ?? [];
  const nodeIp = (nodes[0]?.status?.addresses ?? []).find((a) => a.type === "InternalIP")?.address;
  if (!nodeIp) return;
  await api.discoveryv1
    .createNamespacedEndpointSlice({
      namespace: "default",
      body: {
        apiVersion: "discovery.k8s.io/v1",
        kind: "EndpointSlice",
        metadata: { name: "kubernetes", namespace: "default", uid: "kubernetes0000000slice", labels: { "kubernetes.io/service-name": "kubernetes" } },
        addressType: "IPv4",
        endpoints: [{ addresses: [nodeIp], conditions: { ready: true } }],
        ports: [{ name: "https", port: 6443, protocol: "TCP" }],
      },
    })
    .catch(() => {});
}

// Creates a cluster ready for kubectl: course images registered, the
// compatibility layer installed, booted. With `paused: true` (default) time
// only moves when you call `advance(ms)`, which makes tests and lessons
// deterministic; pass `paused: false` for a cluster that runs in real time.
// k3s ships its own ingress controller, traefik: a Deployment and a Service in kube-system and an
// IngressClass marked as the default one. A cluster made with `ingress: true` has the same three
// things; the pod routes by the Ingress objects (see TraefikImage in images.js).
// Webernetes's network serves ClusterIP and NodePort Services only, so the Service is kept as a
// NodePort one and shown as the LoadBalancer it is on k3s (resources.js, shownService).
export const LB_ANNOTATION = "webernetes.ngrok.com/load-balancer";
async function installIngressController(cluster, paused) {
  const store = getStore(cluster);
  const labels = { "app.kubernetes.io/instance": "traefik-kube-system", "app.kubernetes.io/name": "traefik" };
  const meta = {
    labels: { ...labels, "app.kubernetes.io/managed-by": "Helm", "helm.sh/chart": "traefik-34.2.1_up34.2.0" },
    annotations: { "meta.helm.sh/release-name": "traefik", "meta.helm.sh/release-namespace": "kube-system" },
  };
  await cluster.api.appsv1.createNamespacedDeployment({
    namespace: "kube-system",
    body: {
      apiVersion: "apps/v1",
      kind: "Deployment",
      metadata: { name: "traefik", namespace: "kube-system", ...structuredClone(meta) },
      spec: {
        replicas: 1,
        selector: { matchLabels: { ...labels } },
        template: {
          metadata: { labels: { ...labels } },
          spec: { containers: [{ name: "traefik", image: `${TRAEFIK_IMAGE}:${TRAEFIK_VERSION}`, ports: [{ name: "web", containerPort: 8000, protocol: "TCP" }, { name: "websecure", containerPort: 8443, protocol: "TCP" }] }] },
        },
      },
    },
  });
  await cluster.api.corev1.createNamespacedService({
    namespace: "kube-system",
    body: {
      apiVersion: "v1",
      kind: "Service",
      metadata: { name: "traefik", namespace: "kube-system", labels: { ...meta.labels }, annotations: { ...meta.annotations, [LB_ANNOTATION]: "true" } },
      spec: {
        type: "NodePort",
        selector: { ...labels },
        ports: [
          { name: "web", port: 80, protocol: "TCP", targetPort: 8000 },
          { name: "websecure", port: 443, protocol: "TCP", targetPort: 8443 },
        ],
        sessionAffinity: "None",
        internalTrafficPolicy: "Cluster",
        externalTrafficPolicy: "Cluster",
        ipFamilies: ["IPv4"],
        ipFamilyPolicy: "PreferDualStack",
      },
    },
  });
  store.ingressController = { className: INGRESS_CLASS, created: cluster.clock.nowMs() };
  if (paused) await advance(cluster, 3000);
}

export async function createSimulation(options = {}) {
  const { paused = true, images = [], files = {}, ingress = false, ...clusterOptions } = options;
  const cluster = new Cluster({ seed: 1, ...clusterOptions });
  for (const image of [...courseImages(), ...images]) cluster.registerImage(image);
  installCompat(cluster);
  if (paused) {
    cluster.pause();
    let done = false;
    let failure;
    cluster.init().then(
      () => (done = true),
      (e) => {
        failure = e;
        done = true;
      },
    );
    while (!done) {
      cluster.clock.step(50);
      await settle();
    }
    if (failure) throw failure;
    // Let the control plane pods start.
    await advance(cluster, 2000);
  } else {
    await cluster.init();
  }
  await createKubernetesService(cluster);
  if (ingress) await installIngressController(cluster, paused);
  const fs = createMemoryFs(files);
  const { createKubectl } = await import("./kubectl.js");
  const kubectl = createKubectl(cluster, { fs });
  return {
    cluster,
    kubectl,
    fs,
    run: (line) => kubectl.run(line),
    advance: (ms, opts) => advance(cluster, ms, opts),
    close: () => cluster.close(),
  };
}

// 40000 -> "40s", 80000 -> "1m20s", 300000 -> "5m0s": Go's time.Duration.String for whole seconds
function goDuration(ms) {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60), s = sec % 60;
  return m < 60 ? `${m}m${s}s` : `${Math.floor(m / 60)}h${m % 60}m${s}s`;
}
