// Table columns and cells for `kubectl get`, following
// kubernetes/pkg/printers/internalversion/printers.go (v1.34):
// podColumnDefinitions/printPod, deploymentColumnDefinitions/printDeployment,
// replicaSetColumnDefinitions/printReplicaSet, serviceColumnDefinitions/
// printService (+ getServiceExternalIP, makePortString), namespace, node,
// event (printEvent), configMap and secret printers.

import { since } from "./duration.js";
import { formatLabels, formatLabelSelector } from "./selectors.js";

const rv = (o) => Number(o.metadata?.resourceVersion ?? 0);
const ts = (v) => (v instanceof Date ? v.getTime() : v ? Date.parse(v) : NaN);

export const COLUMNS = {
  Pod: {
    base: ["NAME", "READY", "STATUS", "RESTARTS", "AGE"],
    wide: ["IP", "NODE", "NOMINATED NODE", "READINESS GATES"],
  },
  Deployment: {
    base: ["NAME", "READY", "UP-TO-DATE", "AVAILABLE", "AGE"],
    wide: ["CONTAINERS", "IMAGES", "SELECTOR"],
  },
  ReplicaSet: {
    base: ["NAME", "DESIRED", "CURRENT", "READY", "AGE"],
    wide: ["CONTAINERS", "IMAGES", "SELECTOR"],
  },
  Service: {
    base: ["NAME", "TYPE", "CLUSTER-IP", "EXTERNAL-IP", "PORT(S)", "AGE"],
    wide: ["SELECTOR"],
  },
  EndpointSlice: { base: ["NAME", "ADDRESSTYPE", "PORTS", "ENDPOINTS", "AGE"], wide: [] },
  Endpoints: { base: ["NAME", "ENDPOINTS", "AGE"], wide: [] },
  Namespace: { base: ["NAME", "STATUS", "AGE"], wide: [] },
  Node: {
    base: ["NAME", "STATUS", "ROLES", "AGE", "VERSION"],
    wide: ["INTERNAL-IP", "EXTERNAL-IP", "OS-IMAGE", "KERNEL-VERSION", "CONTAINER-RUNTIME"],
  },
  Event: {
    base: ["LAST SEEN", "TYPE", "REASON", "OBJECT", "MESSAGE"],
    wideAll: ["LAST SEEN", "TYPE", "REASON", "OBJECT", "SUBOBJECT", "SOURCE", "MESSAGE", "FIRST SEEN", "COUNT", "NAME"],
  },
  ConfigMap: { base: ["NAME", "DATA", "AGE"], wide: [] },
  Ingress: { base: ["NAME", "CLASS", "HOSTS", "ADDRESS", "PORTS", "AGE"], wide: [] },
  IngressClass: { base: ["NAME", "CONTROLLER", "PARAMETERS", "AGE"], wide: [] },
  Secret: { base: ["NAME", "TYPE", "DATA", "AGE"], wide: [] },
};

export function headers(kind, wide) {
  const c = COLUMNS[kind];
  if (kind === "Event" && wide) return c.wideAll;
  return wide ? [...c.base, ...c.wide] : c.base;
}

// The STATUS column of a pod (printPod).
export function podStatusReason(pod) {
  const status = pod.status ?? {};
  let reason = status.phase ?? "";
  if (status.reason) reason = status.reason;
  for (const c of status.conditions ?? []) {
    if (c.type === "PodScheduled" && c.reason === "SchedulingGated") reason = "SchedulingGated";
  }
  let hasRunning = false;
  const statuses = status.containerStatuses ?? [];
  for (let i = statuses.length - 1; i >= 0; i--) {
    const cs = statuses[i];
    const st = cs.state ?? {};
    if (st.waiting && st.waiting.reason) reason = st.waiting.reason;
    else if (st.terminated && st.terminated.reason) reason = st.terminated.reason;
    else if (st.terminated) {
      reason = st.terminated.signal ? `Signal:${st.terminated.signal}` : `ExitCode:${st.terminated.exitCode ?? 0}`;
    } else if (cs.ready && st.running) hasRunning = true;
  }
  if (reason === "Completed" && hasRunning) {
    const ready = (status.conditions ?? []).some((c) => c.type === "Ready" && c.status === "True");
    reason = ready ? "Running" : "NotReady";
  }
  const phase = status.phase;
  if (pod.metadata?.deletionTimestamp && status.reason === "NodeLost") reason = "Unknown";
  else if (pod.metadata?.deletionTimestamp && phase !== "Succeeded" && phase !== "Failed") reason = "Terminating";
  return reason;
}

function podRow(pod, wide, now) {
  const status = pod.status ?? {};
  const total = (pod.spec?.containers ?? []).length;
  let ready = 0;
  let restarts = 0;
  let lastRestart = NaN;
  for (const cs of status.containerStatuses ?? []) {
    restarts += cs.restartCount ?? 0;
    const fin = ts(cs.lastState?.terminated?.finishedAt);
    if (Number.isFinite(fin) && !(lastRestart >= fin)) lastRestart = fin;
    const st = cs.state ?? {};
    if (!(st.waiting && st.waiting.reason) && !st.terminated && cs.ready && st.running) ready++;
  }
  const reason = podStatusReason(pod);
  let restartsStr = String(restarts);
  if (restarts !== 0 && Number.isFinite(lastRestart)) restartsStr = `${restarts} (${since(lastRestart, now)} ago)`;
  const row = [pod.metadata.name, `${ready}/${total}`, reason, restartsStr, since(pod.metadata.creationTimestamp, now)];
  if (wide) {
    const ip = status.podIPs?.[0]?.ip || status.podIP || "<none>";
    const gates = pod.spec?.readinessGates ?? [];
    let gatesStr = "<none>";
    if (gates.length > 0) {
      const t = gates.filter((g) => (status.conditions ?? []).some((c) => c.type === g.conditionType && c.status === "True")).length;
      gatesStr = `${t}/${gates.length}`;
    }
    row.push(ip, pod.spec?.nodeName || "<none>", status.nominatedNodeName || "<none>", gatesStr);
  }
  return row;
}

function containerCells(containers = []) {
  return [containers.map((c) => c.name).join(","), containers.map((c) => c.image).join(",")];
}

function deploymentRow(d, wide, now) {
  const replicas = d.spec?.replicas ?? 1;
  const s = d.status ?? {};
  const row = [d.metadata.name, `${s.readyReplicas ?? 0}/${replicas}`, String(s.updatedReplicas ?? 0), String(s.availableReplicas ?? 0), since(d.metadata.creationTimestamp, now)];
  if (wide) {
    const sel = formatLabelSelector(d.spec?.selector);
    row.push(...containerCells(d.spec?.template?.spec?.containers), sel === "<none>" ? "" : sel);
  }
  return row;
}

function replicaSetRow(rs, wide, now) {
  const s = rs.status ?? {};
  const row = [rs.metadata.name, String(rs.spec?.replicas ?? 1), String(s.replicas ?? 0), String(s.readyReplicas ?? 0), since(rs.metadata.creationTimestamp, now)];
  if (wide) row.push(...containerCells(rs.spec?.template?.spec?.containers), formatLabelSelector(rs.spec?.selector));
  return row;
}

export function makePortString(ports = []) {
  return ports
    .map((p) => {
      const proto = p.protocol ?? "TCP";
      return p.nodePort > 0 ? `${p.port}:${p.nodePort}/${proto}` : `${p.port}/${proto}`;
    })
    .join(",");
}

// loadBalancerStatusStringer: the addresses, cut to 16 characters unless -o wide
function loadBalancerString(status, wide) {
  const list = [...new Set((status?.loadBalancer?.ingress ?? []).map((i) => i.ip || i.hostname).filter(Boolean))].sort();
  const r = list.join(",");
  return !wide && r.length > 16 ? r.slice(0, 13) + "..." : r;
}

// printIngress: up to three hosts, then " + N more..."; no host at all is "*"; 443 only with tls
export function ingressRow(ing, wide, now) {
  const hosts = (ing.spec?.rules ?? []).map((r) => r.host).filter(Boolean);
  const shown = hosts.length === 0 ? "*" : hosts.length > 3 ? `${hosts.slice(0, 3).join(",")} + ${hosts.length - 3} more...` : hosts.join(",");
  return [ing.metadata.name, ing.spec?.ingressClassName ?? "<none>", shown, loadBalancerString(ing.status, wide), (ing.spec?.tls ?? []).length ? "80, 443" : "80", since(ing.metadata.creationTimestamp, now)];
}

function externalIP(svc) {
  const type = svc.spec?.type ?? "ClusterIP";
  const ext = svc.spec?.externalIPs ?? [];
  if (type === "ClusterIP" || type === "NodePort") return ext.length ? ext.join(",") : "<none>";
  if (type === "LoadBalancer") {
    const lb = (svc.status?.loadBalancer?.ingress ?? []).map((i) => i.ip || i.hostname).filter(Boolean);
    const all = [...lb, ...ext];
    return all.length ? all.join(",") : "<pending>";
    // (kubectl cuts a list of addresses longer than 16 characters unless -o wide; a cluster of
    // one node, which is what the Ingress lessons run on, never gets there)
  }
  if (type === "ExternalName") return svc.spec?.externalName ?? "";
  return "<unknown>";
}

function serviceRow(svc, wide, now) {
  const ip = svc.spec?.clusterIPs?.[0] ?? svc.spec?.clusterIP ?? "<none>";
  const ports = makePortString(svc.spec?.ports) || "<none>";
  const row = [svc.metadata.name, svc.spec?.type ?? "ClusterIP", ip || "<none>", externalIP(svc), ports, since(svc.metadata.creationTimestamp, now)];
  if (wide) row.push(formatLabels(svc.spec?.selector));
  return row;
}

// printEndpointSlice, formatDiscoveryPorts, formatDiscoveryEndpoints: every address, ready or not,
// up to three and then "+ N more..."; an empty slice prints <unset> twice.
const more = (list, max = 3) => (list.length > max ? `${list.slice(0, max).join(",")} + ${list.length - max} more...` : list.join(","));

function endpointSliceRow(s, now) {
  const addresses = (s.endpoints ?? []).flatMap((e) => e.addresses ?? []);
  const ports = addresses.length ? (s.ports ?? []).map((p) => String(p.port ?? "<unset>")) : [];
  return [s.metadata.name, s.addressType ?? "IPv4", ports.length ? more(ports) : "<unset>", addresses.length ? more(addresses) : "<unset>", since(s.metadata.creationTimestamp, now)];
}

// printEndpoints / formatEndpoints: "ip:port" pairs, three at most.
function endpointsRow(e, now) {
  const list = [];
  for (const ss of e.subsets ?? []) for (const p of ss.ports ?? []) for (const a of ss.addresses ?? []) list.push(`${a.ip}:${p.port}`);
  return [e.metadata.name, list.length ? more(list) : "<none>", since(e.metadata.creationTimestamp, now)];
}

function nodeRoles(node) {
  const roles = new Set();
  for (const [k, v] of Object.entries(node.metadata?.labels ?? {})) {
    if (k.startsWith("node-role.kubernetes.io/")) {
      const r = k.slice("node-role.kubernetes.io/".length);
      if (r) roles.add(r);
    } else if (k === "kubernetes.io/role" && v) roles.add(v);
  }
  return [...roles].sort().join(",") || "<none>";
}

function nodeRow(node, wide, now) {
  const ready = (node.status?.conditions ?? []).find((c) => c.type === "Ready");
  const status = [];
  if (ready) status.push(ready.status === "True" ? "Ready" : "NotReady");
  if (status.length === 0) status.push("Unknown");
  if (node.spec?.unschedulable) status.push("SchedulingDisabled");
  const info = node.status?.nodeInfo ?? {};
  const row = [node.metadata.name, status.join(","), nodeRoles(node), since(node.metadata.creationTimestamp, now), info.kubeletVersion ?? ""];
  if (wide) {
    const addr = (type) => (node.status?.addresses ?? []).find((a) => a.type === type)?.address ?? "<none>";
    row.push(addr("InternalIP"), addr("ExternalIP"), info.osImage || "<unknown>", info.kernelVersion || "<unknown>", info.containerRuntimeVersion || "<unknown>");
  }
  return row;
}

function eventSource(e) {
  const component = e.source?.component || e.reportingComponent || e.reportingController || "";
  const host = e.source?.host || e.reportingInstance || "";
  return host ? `${component}, ${host}` : component;
}

function eventRow(e, wide, now) {
  const first = e.firstTimestamp ? since(e.firstTimestamp, now) : since(e.eventTime, now);
  const last = e.lastTimestamp ? since(e.lastTimestamp, now) : first;
  const io = e.involvedObject ?? {};
  const target = io.name ? `${String(io.kind ?? "").toLowerCase()}/${io.name}` : String(io.kind ?? "").toLowerCase();
  const msg = String(e.message ?? "").trim();
  if (wide) {
    return [last, e.type ?? "", e.reason ?? "", target, io.fieldPath ?? "", eventSource(e), msg, first, String(e.count || 1), e.metadata?.name ?? ""];
  }
  return [last, e.type ?? "", e.reason ?? "", target, msg];
}

export function rowFor(obj, wide, now) {
  switch (obj.kind) {
    case "Pod":
      return podRow(obj, wide, now);
    case "Deployment":
      return deploymentRow(obj, wide, now);
    case "ReplicaSet":
      return replicaSetRow(obj, wide, now);
    case "Service":
      return serviceRow(obj, wide, now);
    case "EndpointSlice":
      return endpointSliceRow(obj, now);
    case "Endpoints":
      return endpointsRow(obj, now);
    case "Namespace":
      return [obj.metadata.name, obj.status?.phase ?? "", since(obj.metadata.creationTimestamp, now)];
    case "Node":
      return nodeRow(obj, wide, now);
    case "Event":
      return eventRow(obj, wide, now);
    case "Ingress":
      return ingressRow(obj, wide, now);
    case "IngressClass":
      return [obj.metadata.name, obj.spec?.controller ?? "", obj.spec?.parameters ? `${obj.spec.parameters.kind}/${obj.spec.parameters.name}` : "<none>", since(obj.metadata.creationTimestamp, now)];
    case "ConfigMap":
      return [obj.metadata.name, String(Object.keys(obj.data ?? {}).length + Object.keys(obj.binaryData ?? {}).length), since(obj.metadata.creationTimestamp, now)];
    case "Secret":
      return [obj.metadata.name, obj.type ?? "Opaque", String(Object.keys(obj.data ?? {}).length), since(obj.metadata.creationTimestamp, now)];
    default:
      return [obj.metadata?.name ?? ""];
  }
}

// Webernetes records every occurrence as its own Event (count 1). A real API
// server's EventCorrelator folds identical events into one with a count and
// first/last timestamps; we do the same before printing.
const sec = (t) => Math.floor(ts(t) / 1000);

// client-go's EventAggregator: events of one object with the same type, reason and source but
// different messages. Nine different messages are kept as they are; from the tenth on they are
// written as ONE event, "(combined from similar events): <the newest message>", counted like a
// repeated one. A Deployment gets there on its second rollout of three pods (one "Scaled up/down
// replica set … from N to M" per step). k3s v1.34.1, 21 Dec 2026: nine lines, then
//   Normal  ScalingReplicaSet  2s (x7 over 17s)  deployment-controller  (combined from similar events): Scaled down replica set shop-5566f54fd9 from 1 to 0
// The record is forgotten after ten quiet minutes. (The real one drops a random message from its
// list of nine when it is full; here the first nine stay, so an old message is never combined.)
const COMBINED = Symbol("combined");
function combineSimilar(events) {
  const at = (e) => ts(e.firstTimestamp ?? e.eventTime);
  const seen = new Map();
  return [...events]
    .sort((a, b) => at(a) - at(b) || rv(a) - rv(b))
    .map((e) => {
      const io = e.involvedObject ?? {};
      const key = [io.kind, io.namespace, io.name, io.uid, e.type, e.reason, e.source?.component, e.source?.host].join("\u0000");
      let rec = seen.get(key);
      if (!rec || at(e) - rec.last > 600_000) seen.set(key, (rec = { messages: new Set(), last: 0 }));
      rec.last = at(e);
      if (rec.messages.has(e.message)) return e;
      if (rec.messages.size < 9) {
        rec.messages.add(e.message);
        return e;
      }
      const combined = { ...e, message: `(combined from similar events): ${e.message}` };
      Object.defineProperty(combined, COMBINED, { value: key, enumerable: false });
      return combined;
    });
}

export function aggregateEvents(events) {
  const groups = new Map();
  for (const e of combineSimilar(events)) {
    const io = e.involvedObject ?? {};
    const key = e[COMBINED] ? `${e[COMBINED]}\u0000combined` : [io.kind, io.namespace, io.name, io.uid, io.fieldPath, e.type, e.reason, e.message, e.source?.component, e.source?.host].join("\u0000");
    const first = ts(e.firstTimestamp ?? e.eventTime);
    const last = ts(e.lastTimestamp ?? e.firstTimestamp ?? e.eventTime);
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { ...e, count: e.count || 1, _first: first, _last: last, _rv: rv(e) });
      continue;
    }
    if (e[COMBINED]) g.message = e.message; // the newest message is the one shown
    g.count += e.count || 1;
    if (rv(e) < g._rv) g._rv = rv(e);
    if (first < g._first) g._first = first;
    if (last > g._last) g._last = last;
  }
  // _n: the order in which the events were first written (to the millisecond, then as stored)
  const order = [...groups.values()].sort((a, b) => a._first - b._first || a._rv - b._rv);
  return order
    .map((g, n) => {
      const { _first, _last, _rv, ...rest } = g;
      return { ...rest, firstTimestamp: new Date(_first).toISOString(), lastTimestamp: new Date(_last).toISOString(), _n: n };
    })
    // An event's times are kept to the second. Events last seen in the same second stay in the
    // order they were first seen (Pulled, Created, Started of a restart, then the probe failure
    // that caused it: k3s v1.34.1, 19 Dec 2026).
    .sort((a, b) => sec(a.lastTimestamp) - sec(b.lastTimestamp) || sec(a.firstTimestamp) - sec(b.firstTimestamp) || a._n - b._n)
    .map(({ _n, ...rest }) => { Object.defineProperty(rest, FIRST_SEEN, { value: _n, enumerable: false }); return rest; });
}

// The same events in the order they were first written (what the API server returns for one object).
const FIRST_SEEN = Symbol("first seen");
export function firstSeenOrder(list) {
  return [...list].sort((a, b) => (a[FIRST_SEEN] ?? 0) - (b[FIRST_SEEN] ?? 0));
}
