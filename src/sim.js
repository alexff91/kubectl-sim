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
import { courseImages } from "./images.js";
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

function resolveConfigEnv(cluster, pod, container, envs) {
  const ns = pod.metadata?.namespace ?? "default";
  const store = getStore(cluster);
  const values = new Map(envs.map((e) => [e.name, e.value]));
  const order = envs.map((e) => e.name);
  const put = (name, value) => {
    if (!values.has(name)) order.push(name);
    values.set(name, value);
  };
  const lookup = (kind, name) => {
    const obj = (kind === "configmap" ? store.configmaps : store.secrets).get(`${ns}/${name}`);
    if (!obj) return undefined;
    if (kind === "configmap") return { ...(obj.data ?? {}) };
    const out = {};
    for (const [k, v] of Object.entries(obj.data ?? {})) out[k] = decodeBase64(v);
    return out;
  };
  // envFrom first; explicit env wins, as in the kubelet.
  for (const src of container.envFrom ?? []) {
    const ref = src.configMapRef ? ["configmap", src.configMapRef] : src.secretRef ? ["secret", src.secretRef] : null;
    if (!ref) continue;
    const data = lookup(ref[0], ref[1].name);
    if (!data) {
      if (ref[1].optional) continue;
      return [[], new Error(`${ref[0]} "${ref[1].name}" not found`)];
    }
    for (const [k, v] of Object.entries(data)) {
      const explicit = (container.env ?? []).some((e) => e.name === (src.prefix ?? "") + k);
      if (!explicit) put((src.prefix ?? "") + k, v);
    }
  }
  for (const e of container.env ?? []) {
    const vf = e.valueFrom;
    if (!vf) continue;
    const ref = vf.configMapKeyRef ? ["configmap", vf.configMapKeyRef] : vf.secretKeyRef ? ["secret", vf.secretKeyRef] : null;
    if (!ref) continue;
    const data = lookup(ref[0], ref[1].name);
    if (!data) {
      if (ref[1].optional) continue;
      return [[], new Error(`${ref[0]} "${ref[1].name}" not found`)];
    }
    if (!(ref[1].key in data)) {
      if (ref[1].optional) continue;
      const what = ref[0] === "configmap" ? "configmap" : "secret";
      return [[], new Error(`couldn't find key ${ref[1].key} in ${what[0].toUpperCase() + what.slice(1)} ${ns}/${ref[1].name}`)];
    }
    put(e.name, data[ref[1].key]);
  }
  return [order.map((name) => ({ name, value: values.get(name) })), undefined];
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
