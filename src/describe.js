// `kubectl describe` for pods, deployments and services, following
// staging/src/k8s.io/kubectl/pkg/describe/describe.go (v1.34): describePod,
// describeContainers and helpers, DescribePodTemplate, describeDeployment,
// describeService, DescribeEvents, printLabelsMultiline,
// printAnnotationsMultiline. Output goes through a Go-tabwriter port with
// the same settings as describe's tabbedString (minwidth 0, padding 2).

import { TabWriter } from "./tabwriter.js";
import { since, rfc1123z } from "./duration.js";
import { formatLabels, formatLabelSelector } from "./selectors.js";
import { aggregateEvents } from "./printers.js";
import { podResources, milliCpu, memoryBytes, formatCpu, formatBinary } from "./quantity.js";

const LAST_APPLIED = "kubectl.kubernetes.io/last-applied-configuration";
const MAX_ANNOTATION_LEN = 140;
// Webernetes keeps internal state in annotations under this prefix; a real
// cluster has nothing like it, so we do not show it.
export const SIM_PREFIX = "webernetes.ngrok.com/";

class PrefixWriter {
  constructor() {
    this.tw = new TabWriter({ minwidth: 0, padding: 2 });
  }
  write(level, text) {
    this.tw.write("  ".repeat(level) + text);
  }
  line(text) {
    this.tw.write(text + "\n");
  }
  flush() {
    this.tw.flush();
  }
  toString() {
    return this.tw.toString();
  }
}

function printLabelsMultiline(w, title, labels, initialIndent = "", innerIndent = "\t") {
  w.write(0, `${initialIndent}${title}:${innerIndent}`);
  const keys = Object.keys(labels ?? {}).sort();
  if (keys.length === 0) {
    w.line("<none>");
    return;
  }
  keys.forEach((k, i) => {
    if (i !== 0) {
      w.write(0, initialIndent);
      w.write(0, innerIndent);
    }
    w.write(0, `${k}=${labels[k]}\n`);
  });
}

function printAnnotationsMultiline(w, title, annotations) {
  w.write(0, `${title}:\t`);
  const keys = Object.keys(annotations ?? {})
    .filter((k) => k !== LAST_APPLIED && !k.startsWith(SIM_PREFIX))
    .sort();
  if (keys.length === 0) {
    w.line("<none>");
    return;
  }
  keys.forEach((k, i) => {
    if (i !== 0) w.write(0, "\t");
    const value = String(annotations[k]).replace(/\n$/, "");
    if (value.length + k.length + 2 > MAX_ANNOTATION_LEN || value.includes("\n")) {
      w.write(0, `${k}:\n`);
      for (const s of value.split("\n")) {
        w.write(0, `\t  ${s.length > MAX_ANNOTATION_LEN - 2 ? s.slice(0, MAX_ANNOTATION_LEN - 2) + "..." : s}\n`);
      }
    } else {
      w.write(0, `${k}: ${value}\n`);
    }
  });
}

// resource.Quantity.String() canonical form, for the common cases.
export function canonicalQuantity(q) {
  const s = String(q).trim();
  const m = /^([+-]?\d+(?:\.\d+)?)(Ki|Mi|Gi|Ti|Pi|Ei|m|k|M|G|T|P|E)?$/.exec(s);
  if (!m) return s;
  const n = Number(m[1]);
  const suf = m[2] ?? "";
  if (/i$/.test(suf)) {
    const order = ["", "Ki", "Mi", "Gi", "Ti", "Pi", "Ei"];
    let bytes = n * 1024 ** order.indexOf(suf);
    if (!Number.isInteger(bytes)) return s;
    let i = 0;
    while (i < order.length - 1 && bytes % 1024 === 0 && bytes !== 0) {
      bytes /= 1024;
      i++;
    }
    return `${bytes}${order[i]}`;
  }
  const exp = { m: -3, "": 0, k: 3, M: 6, G: 9, T: 12, P: 15, E: 18 }[suf];
  let milli = Math.round(n * 10 ** (exp + 3));
  if (milli === 0) return "0";
  const order = ["m", "", "k", "M", "G", "T", "P", "E"];
  let i = 0;
  while (i < order.length - 1 && milli % 1000 === 0) {
    milli /= 1000;
    i++;
  }
  return `${milli}${order[i]}`;
}

function describeResources(resources, w, level) {
  if (!resources) return;
  const lim = resources.limits ?? {};
  const req = resources.requests ?? {};
  if (Object.keys(lim).length > 0) w.write(level, "Limits:\n");
  for (const k of Object.keys(lim).sort()) w.write(level + 1, `${k}:\t${canonicalQuantity(lim[k])}\n`);
  if (Object.keys(req).length > 0) w.write(level, "Requests:\n");
  for (const k of Object.keys(req).sort()) w.write(level + 1, `${k}:\t${canonicalQuantity(req[k])}\n`);
}

function portString(port) {
  return port === undefined || port === null ? "" : String(port);
}

export function describeProbe(p) {
  const attrs = `delay=${p.initialDelaySeconds ?? 0}s timeout=${p.timeoutSeconds ?? 1}s period=${p.periodSeconds ?? 10}s #success=${p.successThreshold ?? 1} #failure=${p.failureThreshold ?? 3}`;
  if (p.exec) return `exec [${(p.exec.command ?? []).join(" ")}] ${attrs}`;
  if (p.httpGet) {
    const scheme = String(p.httpGet.scheme ?? "HTTP").toLowerCase();
    const host = p.httpGet.host ?? "";
    const port = portString(p.httpGet.port);
    const hostPort = port ? (host.includes(":") ? `[${host}]:${port}` : `${host}:${port}`) : host;
    // Go's url.URL puts a slash before a path that has none ("healthz" prints as /healthz)
    const path = p.httpGet.path ?? "";
    return `http-get ${scheme}://${hostPort}${path && !path.startsWith("/") ? "/" : ""}${path} ${attrs}`;
  }
  if (p.tcpSocket) return `tcp-socket ${p.tcpSocket.host ?? ""}:${portString(p.tcpSocket.port)} ${attrs}`;
  if (p.grpc) return `grpc <pod>:${p.grpc.port} ${p.grpc.service ?? ""} ${attrs}`;
  return `unknown ${attrs}`;
}

function describeStatus(name, state, w) {
  state = state ?? {};
  if (state.running) {
    w.write(2, `${name}:\tRunning\n`);
    w.write(3, `Started:\t${rfc1123z(state.running.startedAt)}\n`);
  } else if (state.waiting) {
    w.write(2, `${name}:\tWaiting\n`);
    if (state.waiting.reason) w.write(3, `Reason:\t${state.waiting.reason}\n`);
  } else if (state.terminated) {
    const t = state.terminated;
    w.write(2, `${name}:\tTerminated\n`);
    if (t.reason) w.write(3, `Reason:\t${t.reason}\n`);
    if (t.message) w.write(3, `Message:\t${t.message}\n`);
    w.write(3, `Exit Code:\t${t.exitCode ?? 0}\n`);
    if (t.signal > 0) w.write(3, `Signal:\t${t.signal}\n`);
    w.write(3, `Started:\t${t.startedAt ? rfc1123z(t.startedAt) : rfc1123z(0)}\n`);
    w.write(3, `Finished:\t${t.finishedAt ? rfc1123z(t.finishedAt) : rfc1123z(0)}\n`);
  } else {
    w.write(2, `${name}:\tWaiting\n`);
  }
}

function describeEnv(container, w) {
  const env = container.env ?? [];
  // envFrom has a heading of its own, above Environment (k3s v1.34.1, 18 Dec 2026)
  if ((container.envFrom ?? []).length) w.write(2, "Environment Variables from:\n");
  for (const e of container.envFrom ?? []) {
    let from = "";
    let name = "";
    let optional = false;
    if (e.configMapRef) {
      from = "ConfigMap";
      name = e.configMapRef.name;
      optional = !!e.configMapRef.optional;
    } else if (e.secretRef) {
      from = "Secret";
      name = e.secretRef.name;
      optional = !!e.secretRef.optional;
    }
    if (!e.prefix) w.write(3, `${name}\t${from}\tOptional: ${optional}\n`);
    else w.write(3, `${name}\t${from} with prefix '${e.prefix}'\tOptional: ${optional}\n`);
  }
  w.write(2, `Environment:${env.length === 0 ? "\t<none>" : ""}\n`);
  for (const e of env) {
    if (!e.valueFrom) {
      String(e.value ?? "")
        .split("\n")
        .forEach((s, i) => (i === 0 ? w.write(3, `${e.name}:\t${s}\n`) : w.write(3, `\t${s}\n`)));
      continue;
    }
    const vf = e.valueFrom;
    if (vf.fieldRef) w.write(3, `${e.name}:\t (${vf.fieldRef.apiVersion ?? "v1"}:${vf.fieldRef.fieldPath})\n`);
    else if (vf.secretKeyRef) w.write(3, `${e.name}:\t<set to the key '${vf.secretKeyRef.key}' in secret '${vf.secretKeyRef.name}'>\tOptional: ${!!vf.secretKeyRef.optional}\n`);
    else if (vf.configMapKeyRef) w.write(3, `${e.name}:\t<set to the key '${vf.configMapKeyRef.key}' of config map '${vf.configMapKeyRef.name}'>\tOptional: ${!!vf.configMapKeyRef.optional}\n`);
  }
}

function describeContainers(label, containers, statuses, w, space) {
  const byName = new Map((statuses ?? []).map((s) => [s.name, s]));
  w.write(0, `${space}${label}:${containers.length === 0 ? " <none>" : ""}\n`);
  for (const c of containers) {
    const st = byName.get(c.name);
    w.write(1, `${space ? " " : ""}${c.name}:\n`);
    if (st) w.write(2, `Container ID:\t${st.containerID ?? ""}\n`);
    w.write(2, `Image:\t${c.image}\n`);
    if (st) w.write(2, `Image ID:\t${st.imageID ?? ""}\n`);
    const ports = (c.ports ?? []).map((p) => `${p.containerPort}/${p.protocol ?? "TCP"}${p.name ? ` (${p.name})` : ""}`).join(", ");
    const hostPorts = (c.ports ?? []).map((p) => `${p.hostPort ?? 0}/${p.protocol ?? "TCP"}${p.name ? ` (${p.name})` : ""}`).join(", ");
    if (ports.includes(",")) w.write(2, `Ports:\t${ports}\n`);
    else w.write(2, `Port:\t${ports || "<none>"}\n`);
    if (hostPorts.includes(",")) w.write(2, `Host Ports:\t${hostPorts}\n`);
    else w.write(2, `Host Port:\t${hostPorts || "<none>"}\n`);
    if ((c.command ?? []).length) {
      w.write(2, "Command:\n");
      for (const x of c.command) for (const s of String(x).split("\n")) w.write(3, `${s}\n`);
    }
    if ((c.args ?? []).length) {
      w.write(2, "Args:\n");
      for (const x of c.args) for (const s of String(x).split("\n")) w.write(3, `${s}\n`);
    }
    if (st) {
      describeStatus("State", st.state, w);
      if (st.lastState?.terminated) describeStatus("Last State", st.lastState, w);
      w.write(2, `Ready:\t${st.ready ? "True" : "False"}\n`);
      w.write(2, `Restart Count:\t${st.restartCount ?? 0}\n`);
    }
    describeResources(c.resources, w, 2);
    if (c.livenessProbe) w.write(2, `Liveness:\t${describeProbe(c.livenessProbe)}\n`);
    if (c.readinessProbe) w.write(2, `Readiness:\t${describeProbe(c.readinessProbe)}\n`);
    if (c.startupProbe) w.write(2, `Startup:\t${describeProbe(c.startupProbe)}\n`);
    describeEnv(c, w);
    const mounts = c.volumeMounts ?? [];
    w.write(2, `Mounts:${mounts.length === 0 ? "\t<none>" : ""}\n`);
    for (const m of mounts) w.write(3, `${m.mountPath} from ${m.name} (${m.readOnly ? "ro" : "rw"})\n`);
  }
}

function describeEvents(events, w, now) {
  if (!events || events.length === 0) {
    w.write(0, "Events:\t<none>\n");
    return;
  }
  w.flush();
  w.write(0, "Events:\n  Type\tReason\tAge\tFrom\tMessage\n");
  w.write(1, "----\t------\t----\t----\t-------\n");
  for (const e of aggregateEvents(events)) {
    const first = since(e.firstTimestamp ?? e.eventTime, now);
    const interval = e.count > 1 ? `${since(e.lastTimestamp, now)} (x${e.count} over ${first})` : first;
    const source = e.source?.component || e.reportingController || e.reportingComponent || "";
    w.write(1, `${e.type ?? ""}\t${e.reason ?? ""}\t${interval}\t${source}\t${String(e.message ?? "").trim()}\n`);
  }
}

// qos.GetPodQOS, simplified to cpu and memory.
export function podQOS(pod) {
  let anyRequest = false;
  let anyLimit = false;
  let guaranteed = true;
  for (const c of pod.spec?.containers ?? []) {
    const lim = c.resources?.limits ?? {};
    const req = { ...lim, ...(c.resources?.requests ?? {}) };
    for (const r of ["cpu", "memory"]) {
      if (req[r] !== undefined && canonicalQuantity(req[r]) !== "0") anyRequest = true;
      if (lim[r] !== undefined && canonicalQuantity(lim[r]) !== "0") anyLimit = true;
      if (lim[r] === undefined || req[r] === undefined || canonicalQuantity(lim[r]) !== canonicalQuantity(req[r])) guaranteed = false;
    }
  }
  if (!anyRequest && !anyLimit) return "BestEffort";
  return guaranteed ? "Guaranteed" : "Burstable";
}

function controllerOf(obj) {
  const ref = (obj.metadata?.ownerReferences ?? []).find((r) => r.controller);
  return ref ? `${ref.kind}/${ref.name}` : "";
}

export function describePod(pod, events, now) {
  const w = new PrefixWriter();
  const m = pod.metadata;
  const s = pod.status ?? {};
  w.write(0, `Name:\t${m.name}\n`);
  w.write(0, `Namespace:\t${m.namespace}\n`);
  // A real API server's Priority and ServiceAccount admission plugins set
  // these on every pod; Webernetes has no admission, so default them here.
  w.write(0, `Priority:\t${pod.spec?.priority ?? 0}\n`);
  w.write(0, `Service Account:\t${pod.spec?.serviceAccountName || "default"}\n`);
  w.write(0, pod.spec?.nodeName ? `Node:\t${pod.spec.nodeName}/${s.hostIP ?? ""}\n` : "Node:\t<none>\n");
  if (s.startTime) w.write(0, `Start Time:\t${rfc1123z(s.startTime)}\n`);
  printLabelsMultiline(w, "Labels", m.labels);
  printAnnotationsMultiline(w, "Annotations", m.annotations);
  if (m.deletionTimestamp && s.phase !== "Failed" && s.phase !== "Succeeded") {
    w.write(0, `Status:\tTerminating (lasts ${since(m.deletionTimestamp, now)})\n`);
    w.write(0, `Termination Grace Period:\t${m.deletionGracePeriodSeconds ?? 30}s\n`);
  } else {
    w.write(0, `Status:\t${s.phase ?? ""}\n`);
  }
  if (s.reason) w.write(0, `Reason:\t${s.reason}\n`);
  if (s.message) w.write(0, `Message:\t${s.message}\n`);
  w.write(0, `IP:\t${s.podIP ?? ""}\n`);
  const ips = s.podIPs ?? (s.podIP ? [{ ip: s.podIP }] : []);
  if (ips.length === 0) w.write(0, "IPs:\t<none>\n");
  else {
    w.write(0, "IPs:\n");
    for (const ip of ips) w.write(1, `IP:\t${ip.ip}\n`);
  }
  const ctl = controllerOf(pod);
  if (ctl) w.write(0, `Controlled By:\t${ctl}\n`);
  describeContainers("Containers", pod.spec?.containers ?? [], s.containerStatuses, w, "");
  if ((s.conditions ?? []).length > 0) {
    w.write(0, "Conditions:\n  Type\tStatus\n");
    for (const c of s.conditions) w.write(1, `${c.type} \t${c.status} \n`);
  }
  w.write(0, (pod.spec?.volumes ?? []).length ? "Volumes:\n" : "Volumes:\t<none>\n");
  for (const v of pod.spec?.volumes ?? []) w.write(1, `${v.name}:\n`);
  w.write(0, `QoS Class:\t${podQOS(pod)}\n`);
  printLabelsMultiline(w, "Node-Selectors", pod.spec?.nodeSelector);
  w.write(0, "Tolerations:\t");
  const tol = pod.spec?.tolerations ?? [];
  if (tol.length === 0) w.line("<none>");
  else
    tol.forEach((t, i) => {
      if (i) w.write(0, "\t");
      let line = t.key ?? "";
      if (t.value) line += `=${t.value}`;
      if (t.effect) line += `:${t.effect}`;
      if (t.operator === "Exists" && !t.value) line += " op=Exists";
      if (t.tolerationSeconds !== undefined) line += ` for ${t.tolerationSeconds}s`;
      w.write(0, line + "\n");
    });
  describeEvents(events, w, now);
  return w.toString();
}

// describeNode and describeNodeResource of kubectl v1.34. What a simulated node does not have (a
// lease, most of System Info, the kubelet's start-up events) is printed empty or left out; the
// tables a learner reads -- Capacity, Allocatable, Non-terminated Pods, Allocated resources -- are
// computed as kubectl computes them: requests and limits of the pods on the node, each as a whole
// percentage of the node's allocatable, rounded down.
export function describeNode(node, pods, events, now) {
  const w = new PrefixWriter();
  const m = node.metadata ?? {};
  const st = node.status ?? {};
  const roles = Object.keys(m.labels ?? {})
    .filter((k) => k.startsWith("node-role.kubernetes.io/"))
    .map((k) => k.slice("node-role.kubernetes.io/".length))
    .sort();
  w.write(0, `Name:\t${m.name}\n`);
  w.write(0, `Roles:\t${roles.length ? roles.join(",") : "<none>"}\n`);
  printLabelsMultiline(w, "Labels", m.labels);
  printAnnotationsMultiline(w, "Annotations", m.annotations);
  w.write(0, `CreationTimestamp:\t${rfc1123z(m.creationTimestamp)}\n`);
  w.write(0, "Taints:\t<none>\n");
  w.write(0, `Unschedulable:\t${!!node.spec?.unschedulable}\n`);
  if ((st.conditions ?? []).length > 0) {
    w.write(0, "Conditions:\n  Type\tStatus\tLastHeartbeatTime\tLastTransitionTime\tReason\tMessage\n");
    w.write(1, "----\t------\t-----------------\t------------------\t------\t-------\n");
    for (const c of st.conditions) w.write(1, `${c.type} \t${c.status} \t${rfc1123z(c.lastHeartbeatTime)} \t${rfc1123z(c.lastTransitionTime)} \t${c.reason ?? ""} \t${c.message ?? ""}\n`);
  }
  w.write(0, "Addresses:\n");
  for (const a of st.addresses ?? []) w.write(1, `${a.type}:\t${a.address}\n`);
  const list = (title, rl) => {
    if (!rl || Object.keys(rl).length === 0) return;
    w.write(0, `${title}:\n`);
    for (const k of Object.keys(rl).sort()) w.write(1, `${k}:\t${rl[k]}\n`);
  };
  list("Capacity", st.capacity);
  list("Allocatable", st.allocatable);
  const info = st.nodeInfo ?? {};
  w.write(0, "System Info:\n");
  w.write(0, `  Machine ID:\t${info.machineID ?? ""}\n`);
  w.write(0, `  System UUID:\t${info.systemUUID ?? ""}\n`);
  w.write(0, `  Boot ID:\t${info.bootID ?? ""}\n`);
  w.write(0, `  Kernel Version:\t${info.kernelVersion ?? ""}\n`);
  w.write(0, `  OS Image:\t${info.osImage ?? ""}\n`);
  w.write(0, `  Operating System:\t${info.operatingSystem ?? ""}\n`);
  w.write(0, `  Architecture:\t${info.architecture ?? ""}\n`);
  w.write(0, `  Container Runtime Version:\t${info.containerRuntimeVersion ?? ""}\n`);
  w.write(0, `  Kubelet Version:\t${info.kubeletVersion ?? ""}\n`);
  w.write(0, `  Kube-Proxy Version:\t${info.kubeProxyVersion ?? ""}\n`);
  if (node.spec?.podCIDR) w.write(0, `PodCIDR:\t${node.spec.podCIDR}\n`);
  if ((node.spec?.podCIDRs ?? []).length) w.write(0, `PodCIDRs:\t${node.spec.podCIDRs.join(",")}\n`);
  const alloc = { cpu: milliCpu(st.allocatable?.cpu), memory: memoryBytes(st.allocatable?.memory) };
  const pct = (n, of) => (of > 0 ? Math.trunc((n * 100) / of) : 0);
  // a pod's own figure is printed as it is written (128M stays 128M); only sums are reformatted
  const own = (pod, key, res) => {
    const cs = pod.spec?.containers ?? [];
    if (cs.length === 1) {
      const lim = cs[0].resources?.limits ?? {};
      const v = key === "limits" ? lim[res] : { ...lim, ...(cs[0].resources?.requests ?? {}) }[res];
      return v === undefined ? "0" : canonicalQuantity(v);
    }
    const r = podResources(pod);
    return res === "cpu" ? formatCpu(key === "limits" ? r.cpuLimit : r.cpuRequest) : formatBinary(key === "limits" ? r.memoryLimit : r.memoryRequest);
  };
  w.write(0, `Non-terminated Pods:\t(${pods.length} in total)\n`);
  w.write(1, "Namespace\tName\t\tCPU Requests\tCPU Limits\tMemory Requests\tMemory Limits\tAge\n");
  w.write(1, "---------\t----\t\t------------\t----------\t---------------\t-------------\t---\n");
  const total = { cpuRequest: 0, cpuLimit: 0, memoryRequest: 0, memoryLimit: 0 };
  for (const pod of pods) {
    const r = podResources(pod);
    for (const k of Object.keys(total)) total[k] += r[k];
    w.write(
      1,
      `${pod.metadata.namespace}\t${pod.metadata.name}\t\t${own(pod, "requests", "cpu")} (${pct(r.cpuRequest, alloc.cpu)}%)\t${own(pod, "limits", "cpu")} (${pct(r.cpuLimit, alloc.cpu)}%)\t${own(pod, "requests", "memory")} (${pct(r.memoryRequest, alloc.memory)}%)\t${own(pod, "limits", "memory")} (${pct(r.memoryLimit, alloc.memory)}%)\t${since(pod.metadata.creationTimestamp, now)}\n`,
    );
  }
  w.write(0, "Allocated resources:\n  (Total limits may be over 100 percent, i.e., overcommitted.)\n");
  w.write(1, "Resource\tRequests\tLimits\n");
  w.write(1, "--------\t--------\t------\n");
  w.write(1, `cpu\t${formatCpu(total.cpuRequest)} (${pct(total.cpuRequest, alloc.cpu)}%)\t${formatCpu(total.cpuLimit)} (${pct(total.cpuLimit, alloc.cpu)}%)\n`);
  w.write(1, `memory\t${formatBinary(total.memoryRequest)} (${pct(total.memoryRequest, alloc.memory)}%)\t${formatBinary(total.memoryLimit)} (${pct(total.memoryLimit, alloc.memory)}%)\n`);
  w.write(1, "ephemeral-storage\t0 (0%)\t0 (0%)\n");
  for (const k of Object.keys(st.allocatable ?? {}).filter((x) => x.startsWith("hugepages-")).sort()) w.write(1, `${k}\t0 (0%)\t0 (0%)\n`);
  describeEvents(events, w, now);
  return w.toString();
}

function describePodTemplate(template, w) {
  w.write(0, "Pod Template:\n");
  printLabelsMultiline(w, "  Labels", template?.metadata?.labels);
  if (Object.keys(template?.metadata?.annotations ?? {}).length > 0) printAnnotationsMultiline(w, "  Annotations", template.metadata.annotations);
  if (template?.spec?.serviceAccountName) w.write(1, `Service Account:\t${template.spec.serviceAccountName}\n`);
  describeContainers("Containers", template?.spec?.containers ?? [], null, w, "  ");
  w.write(0, (template?.spec?.volumes ?? []).length ? "  Volumes:\n" : "  Volumes:\t<none>\n");
  for (const v of template?.spec?.volumes ?? []) w.write(1, ` ${v.name}:\n`);
  printLabelsMultiline(w, "  Node-Selectors", template?.spec?.nodeSelector);
  w.write(0, "  Tolerations:\t");
  w.line((template?.spec?.tolerations ?? []).length ? template.spec.tolerations.map((t) => t.key).join(", ") : "<none>");
}

function rsByLabels(list) {
  const s = list.map((rs) => `${rs.metadata.name} (${rs.status?.replicas ?? 0}/${rs.spec?.replicas ?? 0} replicas created)`).join(", ");
  return s || "<none>";
}

export function describeDeployment(d, oldRSs, newRS, events, now) {
  const w = new PrefixWriter();
  const spec = d.spec ?? {};
  const st = d.status ?? {};
  w.write(0, `Name:\t${d.metadata.name}\n`);
  w.write(0, `Namespace:\t${d.metadata.namespace}\n`);
  w.write(0, `CreationTimestamp:\t${rfc1123z(d.metadata.creationTimestamp)}\n`);
  printLabelsMultiline(w, "Labels", d.metadata.labels);
  printAnnotationsMultiline(w, "Annotations", d.metadata.annotations);
  w.write(0, `Selector:\t${formatLabelSelector(spec.selector)}\n`);
  w.write(0, `Replicas:\t${spec.replicas ?? 1} desired | ${st.updatedReplicas ?? 0} updated | ${st.replicas ?? 0} total | ${st.availableReplicas ?? 0} available | ${st.unavailableReplicas ?? 0} unavailable\n`);
  const type = spec.strategy?.type ?? "RollingUpdate";
  w.write(0, `StrategyType:\t${type}\n`);
  w.write(0, `MinReadySeconds:\t${spec.minReadySeconds ?? 0}\n`);
  if (type === "RollingUpdate") {
    const ru = spec.strategy?.rollingUpdate ?? {};
    w.write(0, `RollingUpdateStrategy:\t${ru.maxUnavailable ?? "25%"} max unavailable, ${ru.maxSurge ?? "25%"} max surge\n`);
  }
  describePodTemplate(spec.template, w);
  if ((st.conditions ?? []).length > 0) {
    w.write(0, "Conditions:\n  Type\tStatus\tReason\n");
    w.write(1, "----\t------\t------\n");
    for (const c of st.conditions) w.write(1, `${c.type} \t${c.status}\t${c.reason ?? ""}\n`);
  }
  if (oldRSs.length > 0 || newRS) {
    w.write(0, `OldReplicaSets:\t${rsByLabels(oldRSs)}\n`);
    w.write(0, `NewReplicaSet:\t${rsByLabels(newRS ? [newRS] : [])}\n`);
  }
  describeEvents(events, w, now);
  return w.toString();
}

// `kubectl describe rs`, after describeReplicaSet in kubectl's describe.go (checked against k3s
// v1.34.1, 16 Dec 2026). pods: the pods the ReplicaSet controls.
export function describeReplicaSet(rs, pods, events, now) {
  const w = new PrefixWriter();
  const owner = (rs.metadata.ownerReferences ?? []).find((r) => r.controller);
  w.write(0, `Name:\t${rs.metadata.name}\n`);
  w.write(0, `Namespace:\t${rs.metadata.namespace}\n`);
  w.write(0, `Selector:\t${formatLabelSelector(rs.spec?.selector)}\n`);
  printLabelsMultiline(w, "Labels", rs.metadata.labels);
  printAnnotationsMultiline(w, "Annotations", rs.metadata.annotations);
  if (owner) w.write(0, `Controlled By:\t${owner.kind}/${owner.name}\n`);
  w.write(0, `Replicas:\t${rs.status?.replicas ?? 0} current / ${rs.spec?.replicas ?? 1} desired\n`);
  const phase = (p) => pods.filter((x) => (x.status?.phase ?? "Pending") === p).length;
  w.write(0, `Pods Status:\t${phase("Running")} Running / ${phase("Pending")} Waiting / ${phase("Succeeded")} Succeeded / ${phase("Failed")} Failed\n`);
  describePodTemplate(rs.spec?.template, w);
  describeEvents(events, w, now);
  return w.toString();
}

export function describeService(svc, slices, events, now) {
  const w = new PrefixWriter();
  const spec = svc.spec ?? {};
  w.write(0, `Name:\t${svc.metadata.name}\n`);
  w.write(0, `Namespace:\t${svc.metadata.namespace}\n`);
  printLabelsMultiline(w, "Labels", svc.metadata.labels);
  printAnnotationsMultiline(w, "Annotations", svc.metadata.annotations);
  // a Service without a selector (kubernetes itself) prints <none> (k3s v1.34.1, 17 Dec 2026)
  w.write(0, `Selector:\t${formatLabels(spec.selector)}\n`);
  const type = spec.type ?? "ClusterIP";
  w.write(0, `Type:\t${type}\n`);
  // The API server fills these in on every Service; Webernetes does not, so the defaults are
  // printed when the object has none.
  w.write(0, `IP Family Policy:\t${spec.ipFamilyPolicy ?? "SingleStack"}\n`);
  w.write(0, `IP Families:\t${(spec.ipFamilies ?? []).length ? spec.ipFamilies.join(",") : "IPv4"}\n`);
  w.write(0, `IP:\t${spec.clusterIP ?? ""}\n`);
  const ips = spec.clusterIPs ?? (spec.clusterIP ? [spec.clusterIP] : []);
  w.write(0, `IPs:\t${ips.length ? ips.join(",") : "<none>"}\n`);
  const lb = (svc.status?.loadBalancer?.ingress ?? []).filter((i) => i.ip || i.hostname);
  if (lb.length) w.write(0, `LoadBalancer Ingress:\t${lb.map((i) => `${i.ip || i.hostname}${i.ipMode ? ` (${i.ipMode})` : ""}`).join(", ")}\n`);
  for (const p of spec.ports ?? []) {
    const name = p.name || "<unset>";
    const proto = p.protocol ?? "TCP";
    w.write(0, `Port:\t${name}\t${p.port}/${proto}\n`);
    const tp = p.targetPort ?? p.port;
    w.write(0, `TargetPort:\t${tp}/${proto}\n`);
    if (p.nodePort) w.write(0, `NodePort:\t${name}\t${p.nodePort}/${proto}\n`);
    w.write(0, `Endpoints:\t${formatEndpoints(slices, p)}\n`);
  }
  w.write(0, `Session Affinity:\t${spec.sessionAffinity ?? "None"}\n`);
  if (type === "NodePort" || type === "LoadBalancer") w.write(0, `External Traffic Policy:\t${spec.externalTrafficPolicy ?? "Cluster"}\n`);
  w.write(0, `Internal Traffic Policy:\t${spec.internalTrafficPolicy ?? "Cluster"}\n`);
  describeEvents(events, w, now);
  return w.toString();
}

// describeIngressV1 (k3s v1.34.1, 22 Dec 2026). `backendOf(backend)` gives the text in brackets
// after "name:port": the pods' addresses, nothing at all for a Service without a ready pod, or
// <error: services "x" not found>.
export function describeIngress(ing, backendOf, events, now) {
  const w = new PrefixWriter();
  const spec = ing.spec ?? {};
  const port = (b) => b?.service?.port?.name || b?.service?.port?.number;
  const backendString = (b) => (b?.service ? `${b.service.name}:${port(b)} (${backendOf(b)})` : "<default>");
  const address = [...new Set((ing.status?.loadBalancer?.ingress ?? []).map((i) => i.ip || i.hostname).filter(Boolean))].sort().join(",");
  w.write(0, `Name:\t${ing.metadata.name}\n`);
  printLabelsMultiline(w, "Labels", ing.metadata.labels);
  w.write(0, `Namespace:\t${ing.metadata.namespace}\n`);
  w.write(0, `Address:\t${address}\n`);
  w.write(0, `Ingress Class:\t${spec.ingressClassName ?? "<none>"}\n`);
  const def = spec.defaultBackend ? backendString(spec.defaultBackend) : "<default>";
  w.write(0, `Default backend:\t${def}\n`);
  if ((spec.tls ?? []).length) {
    w.write(0, "TLS:\n");
    for (const t of spec.tls) w.write(1, `${t.secretName ? t.secretName : "SNI routes"} terminates ${(t.hosts ?? []).join(",")}\n`);
  }
  w.write(0, "Rules:\n");
  w.write(1, "Host\tPath\tBackends\n");
  w.write(1, "----\t----\t--------\n");
  let count = 0;
  for (const rule of spec.rules ?? []) {
    if (!rule.http) continue;
    count++;
    w.write(1, `${rule.host || "*"}\t\n`);
    for (const p of rule.http.paths ?? []) w.write(2, `\t${p.path ?? ""} \t${backendString(p.backend)}\n`);
  }
  if (count === 0) w.write(1, `*\t*\t${def}\n`);
  printAnnotationsMultiline(w, "Annotations", ing.metadata.annotations);
  describeEvents(events, w, now);
  return w.toString();
}

// describeEndpointSliceV1.
export function describeEndpointSlice(s, events, now) {
  const w = new PrefixWriter();
  w.write(0, `Name:\t${s.metadata.name}\n`);
  w.write(0, `Namespace:\t${s.metadata.namespace}\n`);
  printLabelsMultiline(w, "Labels", s.metadata.labels);
  printAnnotationsMultiline(w, "Annotations", s.metadata.annotations);
  w.write(0, `AddressType:\t${s.addressType ?? "IPv4"}\n`);
  if ((s.ports ?? []).length === 0) w.write(0, "Ports: <unset>\n");
  else {
    w.write(0, "Ports:\n");
    w.write(1, "Name\tPort\tProtocol\n");
    w.write(1, "----\t----\t--------\n");
    for (const p of s.ports) w.write(1, `${p.name || "<unset>"}\t${p.port ?? "<unset>"}\t${p.protocol ?? "TCP"}\n`);
  }
  if ((s.endpoints ?? []).length === 0) w.write(0, "Endpoints: <none>\n");
  else {
    w.write(0, "Endpoints:\n");
    for (const e of s.endpoints) {
      w.write(1, `- Addresses:\t${(e.addresses ?? []).join(",") || "<unset>"}\n`);
      w.write(2, "Conditions:\n");
      w.write(3, `Ready:\t${e.conditions?.ready === undefined ? "<unset>" : e.conditions.ready}\n`);
      w.write(2, `Hostname:\t${e.hostname || "<unset>"}\n`);
      if (e.targetRef) w.write(2, `TargetRef:\t${e.targetRef.kind}/${e.targetRef.name}\n`);
      w.write(2, `NodeName:\t${e.nodeName || "<unset>"}\n`);
      w.write(2, `Zone:\t${e.zone || "<unset>"}\n`);
    }
  }
  describeEvents(events, w, now);
  return w.toString();
}

// formatEndpointSlices: up to three ready "ip:port", then " + N more...".
export function formatEndpoints(slices, svcPort) {
  if (!slices || slices.length === 0) return "<none>";
  const list = [];
  let count = 0;
  for (const s of slices) {
    for (const p of s.ports ?? []) {
      if ((p.name ?? "") !== (svcPort.name ?? "")) continue;
      for (const e of s.endpoints ?? []) {
        if (e.conditions?.ready === false) continue;
        if (list.length < 3) list.push(`${e.addresses[0]}:${p.port}`);
        count++;
      }
    }
  }
  if (count === 0) return "";
  return count > 3 ? `${list.join(",")} + ${count - 3} more...` : list.join(",");
}
