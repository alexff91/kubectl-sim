// Resource types kubectl-sim knows, their names and aliases (as in
// `kubectl api-resources`), and how to list/read/delete them.

import { getStore } from "./sim.js";
import { rfc3339 } from "./duration.js";

export function isNotFound(e) {
  return e && (e.name === "NotFound" || e.code === 404 || /HTTP-Code: 404/.test(e.message ?? ""));
}

export function isConflict(e) {
  return e && (e.name === "Conflict" || e.code === 409 || /HTTP-Code: 409/.test(e.message ?? ""));
}

const core = (c) => c.api.corev1;
const apps = (c) => c.api.appsv1;

function storeType(key, kind) {
  return {
    list: async (c, ns) => ({
      items: [...getStore(c)[key].values()].filter((o) => !ns || o.metadata.namespace === ns).map(clone),
    }),
    read: async (c, ns, name) => {
      const o = getStore(c)[key].get(`${ns}/${name}`);
      if (!o) {
        const e = new Error(`${key} "${name}" not found`);
        e.name = "NotFound";
        throw e;
      }
      return clone(o);
    },
    del: async (c, ns, name) => {
      const ok = getStore(c)[key].delete(`${ns}/${name}`);
      if (!ok) {
        const e = new Error(`${key} "${name}" not found`);
        e.name = "NotFound";
        throw e;
      }
    },
    create: async (c, ns, body) => {
      const s = getStore(c);
      const k = `${ns}/${body.metadata.name}`;
      if (s[key].has(k)) {
        const e = new Error(`${key} "${body.metadata.name}" already exists`);
        e.name = "Conflict";
        throw e;
      }
      const nsObj = await c.api.corev1.readNamespace({ name: ns }).catch(() => undefined);
      if (!nsObj) {
        const e = new Error(`namespaces "${ns}" not found`);
        e.name = "NotFound";
        throw e;
      }
      const obj = normalizeStored(c, kind, ns, body);
      s[key].set(k, obj);
      return clone(obj);
    },
    replace: async (c, ns, body) => {
      const s = getStore(c);
      const k = `${ns}/${body.metadata.name}`;
      const prev = s[key].get(k);
      const obj = normalizeStored(c, kind, ns, body, prev);
      s[key].set(k, obj);
      return clone(obj);
    },
  };
}

function normalizeStored(c, kind, ns, body, prev) {
  const s = getStore(c);
  const obj = clone(body);
  obj.apiVersion = "v1";
  obj.kind = kind;
  obj.metadata = { ...obj.metadata, namespace: ns };
  obj.metadata.uid = prev?.metadata.uid ?? `sim-${kind.toLowerCase()}-${++s.uid}`;
  obj.metadata.creationTimestamp = prev?.metadata.creationTimestamp ?? rfc3339(c.clock.nowMs());
  obj.metadata.resourceVersion = String(++s.rv);
  if (kind === "Secret") {
    obj.type = obj.type ?? "Opaque";
    const data = { ...(obj.data ?? {}) };
    for (const [k, v] of Object.entries(obj.stringData ?? {})) data[k] = encodeBase64(String(v));
    delete obj.stringData;
    obj.data = data;
  }
  if (kind === "ConfigMap") {
    for (const [k, v] of Object.entries(obj.data ?? {})) obj.data[k] = String(v);
  }
  return obj;
}

export function encodeBase64(s) {
  const bytes = new TextEncoder().encode(s);
  if (typeof btoa === "function") return btoa(String.fromCharCode(...bytes));
  return Buffer.from(bytes).toString("base64");
}

function clone(o) {
  return o === undefined ? o : structuredClone(o);
}

export const TYPES = [
  {
    resource: "pods",
    singular: "pod",
    short: ["po"],
    kind: "Pod",
    apiVersion: "v1",
    group: "",
    namespaced: true,
    list: (c, ns) => (ns ? core(c).listNamespacedPod({ namespace: ns }) : core(c).listPodForAllNamespaces({})),
    read: (c, ns, name) => core(c).readNamespacedPod({ namespace: ns, name }),
    del: (c, ns, name) => core(c).deleteNamespacedPod({ namespace: ns, name }),
  },
  {
    resource: "services",
    singular: "service",
    short: ["svc"],
    kind: "Service",
    apiVersion: "v1",
    group: "",
    namespaced: true,
    list: (c, ns) => (ns ? core(c).listNamespacedService({ namespace: ns }) : core(c).listServiceForAllNamespaces({})),
    read: (c, ns, name) => core(c).readNamespacedService({ namespace: ns, name }),
    del: (c, ns, name) => core(c).deleteNamespacedService({ namespace: ns, name }),
  },
  {
    resource: "deployments",
    singular: "deployment",
    short: ["deploy"],
    kind: "Deployment",
    apiVersion: "apps/v1",
    group: "apps",
    namespaced: true,
    list: (c, ns) => (ns ? apps(c).listNamespacedDeployment({ namespace: ns }) : apps(c).listDeploymentForAllNamespaces({})),
    read: (c, ns, name) => apps(c).readNamespacedDeployment({ namespace: ns, name }),
    del: (c, ns, name) => apps(c).deleteNamespacedDeployment({ namespace: ns, name }),
  },
  {
    resource: "replicasets",
    singular: "replicaset",
    short: ["rs"],
    kind: "ReplicaSet",
    apiVersion: "apps/v1",
    group: "apps",
    namespaced: true,
    list: (c, ns) => (ns ? apps(c).listNamespacedReplicaSet({ namespace: ns }) : apps(c).listReplicaSetForAllNamespaces({})),
    read: (c, ns, name) => apps(c).readNamespacedReplicaSet({ namespace: ns, name }),
    del: (c, ns, name) => apps(c).deleteNamespacedReplicaSet({ namespace: ns, name }),
  },
  {
    resource: "namespaces",
    singular: "namespace",
    short: ["ns"],
    kind: "Namespace",
    apiVersion: "v1",
    group: "",
    namespaced: false,
    list: (c) => core(c).listNamespace({}),
    read: (c, _ns, name) => core(c).readNamespace({ name }),
    del: (c, _ns, name) => core(c).deleteNamespace({ name }),
  },
  {
    resource: "nodes",
    singular: "node",
    short: ["no"],
    kind: "Node",
    apiVersion: "v1",
    group: "",
    namespaced: false,
    list: (c) => core(c).listNode({}),
    read: (c, _ns, name) => core(c).readNode({ name }),
    del: (c, _ns, name) => core(c).deleteNode({ name }),
  },
  {
    resource: "events",
    singular: "event",
    short: ["ev"],
    kind: "Event",
    apiVersion: "v1",
    group: "",
    namespaced: true,
    list: (c, ns) => (ns ? core(c).listNamespacedEvent({ namespace: ns }) : core(c).listEventForAllNamespaces({})),
    read: (c, ns, name) => core(c).readNamespacedEvent({ namespace: ns, name }),
    del: (c, ns, name) => core(c).deleteNamespacedEvent({ namespace: ns, name }),
  },
  {
    resource: "configmaps",
    singular: "configmap",
    short: ["cm"],
    kind: "ConfigMap",
    apiVersion: "v1",
    group: "",
    namespaced: true,
    ...storeType("configmaps", "ConfigMap"),
  },
  {
    resource: "secrets",
    singular: "secret",
    short: [],
    kind: "Secret",
    apiVersion: "v1",
    group: "",
    namespaced: true,
    ...storeType("secrets", "Secret"),
  },
];

// Kinds kubectl knows but this simulator does not, for honest errors.
export const UNSUPPORTED = {
  ingresses: "Ingress",
  ingress: "Ingress",
  ing: "Ingress",
  statefulsets: "StatefulSet",
  statefulset: "StatefulSet",
  sts: "StatefulSet",
  daemonsets: "DaemonSet",
  daemonset: "DaemonSet",
  ds: "DaemonSet",
  jobs: "Job",
  job: "Job",
  cronjobs: "CronJob",
  cronjob: "CronJob",
  cj: "CronJob",
  persistentvolumeclaims: "PersistentVolumeClaim",
  pvc: "PersistentVolumeClaim",
  horizontalpodautoscalers: "HorizontalPodAutoscaler",
  hpa: "HorizontalPodAutoscaler",
  serviceaccounts: "ServiceAccount",
  sa: "ServiceAccount",
};

export function findType(name) {
  const n = String(name).toLowerCase();
  for (const t of TYPES) {
    if (n === t.resource || n === t.singular || t.short.includes(n)) return t;
    if (t.group && (n === `${t.resource}.${t.group}` || n === `${t.singular}.${t.group}`)) return t;
  }
  return undefined;
}

export function findTypeByKind(kind, apiVersion) {
  return TYPES.find((t) => t.kind === kind && (!apiVersion || t.apiVersion === apiVersion));
}

// "deployment.apps", "pod" — the prefix kubectl prints in "x/name created".
export function kindString(t) {
  return t.group ? `${t.singular}.${t.group}` : t.singular;
}

// "deployments.apps", "pods" — as in `Error from server (NotFound): pods "x" not found`.
export function qualifiedResource(t) {
  return t.group ? `${t.resource}.${t.group}` : t.resource;
}

export async function listItems(cluster, t, ns) {
  const list = await t.list(cluster, ns);
  const items = (list.items ?? []).map((o) => ({ ...o, apiVersion: o.apiVersion ?? t.apiVersion, kind: o.kind ?? t.kind }));
  items.sort((a, b) => {
    const an = `${a.metadata?.namespace ?? ""}/${a.metadata?.name ?? ""}`;
    const bn = `${b.metadata?.namespace ?? ""}/${b.metadata?.name ?? ""}`;
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
  return items;
}

export async function readItem(cluster, t, ns, name) {
  const o = await t.read(cluster, ns, name);
  return { ...o, apiVersion: o.apiVersion ?? t.apiVersion, kind: o.kind ?? t.kind };
}
