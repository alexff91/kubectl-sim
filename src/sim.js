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

import { Cluster } from "@ngrok/webernetes";
import { isOOMKilled } from "./oom.js";
import { courseImages, noteCaller, imageEnv } from "./images.js";
import { createMemoryFs } from "./vfs.js";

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
    s = { configmaps: new Map(), secrets: new Map(), uid: 0, rv: 0 };
    stores.set(cluster, s);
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
      if (!url.port && !service) return url.protocol === "https:" ? 443 : 80;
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
export async function createSimulation(options = {}) {
  const { paused = true, images = [], files = {}, ...clusterOptions } = options;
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
