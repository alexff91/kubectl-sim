// Resource types kubectl-sim knows, their names and aliases (as in
// `kubectl api-resources`), and how to list/read/delete them.

import { getStore, LB_ANNOTATION } from "./sim.js";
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
    list: async (c, ns) => {
      if (key === "configmaps") await ensureRootCA(c);
      const byName = (a, b) => (a.metadata.namespace + "/" + a.metadata.name < b.metadata.namespace + "/" + b.metadata.name ? -1 : 1);
      return { items: [...getStore(c)[key].values()].filter((o) => !ns || o.metadata.namespace === ns).sort(byName).map(clone) };
    },
    read: async (c, ns, name) => {
      if (key === "configmaps") await ensureRootCA(c);
      const o = getStore(c)[key].get(`${ns}/${name}`);
      if (!o) {
        const e = new Error(`${key} "${name}" not found`);
        e.name = "NotFound";
        throw e;
      }
      return clone(o);
    },
    del: async (c, ns, name) => {
      if (key === "configmaps") await ensureRootCA(c);
      const ok = getStore(c)[key].delete(`${ns}/${name}`);
      if (!ok) {
        const e = new Error(`${key} "${name}" not found`);
        e.name = "NotFound";
        throw e;
      }
      // the root-CA publisher puts a deleted kube-root-ca.crt back at once
      if (key === "configmaps") await ensureRootCA(c);
    },
    create: async (c, ns, body) => {
      if (key === "configmaps") await ensureRootCA(c);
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

// Every namespace of a real cluster holds a ConfigMap kube-root-ca.crt: the cluster's CA, mounted
// into every pod so it can check the API server's certificate. So `kubectl get cm` is never empty,
// and a deleted one is back at once (k3s v1.34.1, 18 Dec 2026). The certificate here is a
// placeholder: a simulated cluster has none. It brings its own uid and resourceVersion, so the
// ConfigMaps a person creates keep theirs.
export const ROOT_CA = "kube-root-ca.crt";
const ROOT_CA_TEXT = "-----BEGIN CERTIFICATE-----\n(kubectl-sim: a simulated cluster has no real certificate)\n-----END CERTIFICATE-----\n";
const ROOT_CA_NOTE =
  "Contains a CA bundle that can be used to verify the kube-apiserver when using internal endpoints such as the internal service IP or kubernetes.default.svc. No other usage is guaranteed across distributions of Kubernetes clusters.";
async function ensureRootCA(c) {
  const s = getStore(c);
  s.rootCaSeen ??= new Set();
  const namespaces = (await c.api.corev1.listNamespace({})).items ?? [];
  for (const n of namespaces) {
    const ns = n.metadata.name;
    const k = `${ns}/${ROOT_CA}`;
    if (s.configmaps.has(k)) continue;
    const again = s.rootCaSeen.has(ns);
    s.rootCaSeen.add(ns);
    // a re-created one is a new object: `kubectl delete` waits for the old uid to be gone
    s.rootCaMade = (s.rootCaMade ?? 0) + (again ? 1 : 0);
    s.configmaps.set(k, {
      apiVersion: "v1",
      data: { "ca.crt": ROOT_CA_TEXT },
      kind: "ConfigMap",
      metadata: {
        annotations: { "kubernetes.io/description": ROOT_CA_NOTE },
        creationTimestamp: again ? rfc3339(c.clock.nowMs()) : (n.metadata.creationTimestamp ?? rfc3339(c.clock.nowMs())),
        name: ROOT_CA,
        namespace: ns,
        resourceVersion: "1",
        uid: again ? `kube-root-ca-${ns}-${s.rootCaMade}` : `kube-root-ca-${ns}`,
      },
    });
  }
}

function normalizeStored(c, kind, ns, body, prev) {
  const s = getStore(c);
  const obj = clone(body);
  obj.apiVersion = kind === "Ingress" ? "networking.k8s.io/v1" : "v1";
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
  if (kind === "Ingress") {
    delete obj.status;
    obj.spec = obj.spec ?? {};
    // the DefaultIngressClass admission step: an Ingress written without a class gets the class
    // marked as default, if the cluster has one (k3s v1.34.1, 22 Dec 2026: `create ingress` and a
    // file without ingressClassName both came back with ingressClassName: traefik)
    if (obj.spec.ingressClassName === undefined && s.ingressController && !prev) obj.spec.ingressClassName = s.ingressController.className;
    if (obj.spec.ingressClassName === undefined && prev?.spec?.ingressClassName !== undefined) obj.spec.ingressClassName = prev.spec.ingressClassName;
    const same = prev && JSON.stringify(prev.spec) === JSON.stringify(obj.spec);
    obj.metadata.generation = prev ? (prev.metadata.generation ?? 1) + (same ? 0 : 1) : 1;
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

// "nginx:1.25" as containerd names it: "docker.io/library/nginx:1.25".
export function containerdImageRef(ref) {
  let r = String(ref);
  const first = r.split("/")[0];
  if (!(r.includes("/") && (/[.:]/.test(first) || first === "localhost"))) {
    r = (r.includes("/") ? "docker.io/" : "docker.io/library/") + r;
  }
  const last = r.split("/").at(-1);
  if (!last.includes(":") && !last.includes("@")) r += ":latest";
  return r;
}

// Webernetes words some kubelet events differently from a v1.34 kubelet with
// containerd. Rewrite them to the text a real cluster shows (captured on k3s
// v1.34.1): Pulled, Created, Started, and the image-not-found Failed.
export function realEvent(e) {
  const msg = String(e?.message ?? "");
  const container = /\{([^}]+)\}$/.exec(e?.involvedObject?.fieldPath ?? "")?.[1];
  let m = msg;
  if (e?.reason === "Pulled") m = m.replace(/ already present on machine and can be accessed by the pod$/, " already present on machine");
  else if (e?.reason === "Created" && m === "Container created" && container) m = `Created container: ${container}`;
  else if (e?.reason === "Started" && m === "Container started" && container) m = `Started container ${container}`;
  else if (e?.reason === "Unhealthy") {
    // a port name no container port carries: the kubelet tries to read it as a number
    m = m.replace(/state: invalid port number: (.*)$/, (_all, name) => `state: strconv.Atoi: parsing ${JSON.stringify(name)}: invalid syntax`);
  } else if (e?.reason === "Failed") {
    m = m.replace(
      /failed to pull and unpack image "([^"]+)": failed to resolve reference "([^"]+)": (\S+): not found/,
      (_all, a, b, c) => `failed to pull and unpack image "${containerdImageRef(a)}": failed to resolve reference "${containerdImageRef(b)}": ${containerdImageRef(c)}: not found`,
    );
  }
  return m === msg ? e : { ...e, message: m };
}

// Webernetes keeps one EndpointSlice per Service, named "<service>-simulator", without a creation
// time. The endpointslice controller of a real cluster names it "<service>-" plus five random
// characters (generateName) and creates it with the Service, so that is how it is shown: the
// suffix is drawn from the slice's uid with apimachinery's alphabet, the age is the Service's.
const RAW_NAME = Symbol("raw name");
const SUFFIX_ALPHABET = "bcdfghjklmnpqrstvwxz2456789";
function sliceSuffix(uid) {
  let h = 2166136261;
  let out = "";
  for (let i = 0; i < 5; i++) {
    for (const ch of String(uid) + i) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    out += SUFFIX_ALPHABET[h % SUFFIX_ALPHABET.length];
  }
  return out;
}

async function sliceViews(c, ns) {
  const slices = (ns ? await c.api.discoveryv1.listNamespacedEndpointSlice({ namespace: ns }) : await c.api.discoveryv1.listEndpointSliceForAllNamespaces({})).items ?? [];
  const services = (ns ? await core(c).listNamespacedService({ namespace: ns }) : await core(c).listServiceForAllNamespaces({})).items ?? [];
  return slices.map((s) => {
    const svcName = s.metadata?.labels?.["kubernetes.io/service-name"];
    const raw = s.metadata?.name ?? "";
    if (!svcName || raw !== `${svcName}-simulator`) return s;
    const svc = services.find((x) => x.metadata.name === svcName && x.metadata.namespace === s.metadata.namespace);
    const view = {
      ...s,
      metadata: { ...s.metadata, name: `${svcName}-${sliceSuffix(s.metadata.uid)}`, generateName: `${svcName}-`, creationTimestamp: s.metadata.creationTimestamp ?? svc?.metadata?.creationTimestamp },
    };
    Object.defineProperty(view, RAW_NAME, { value: raw, enumerable: false });
    return view;
  });
}

const ipKey = (ip) => String(ip).split(".").map((n) => n.padStart(3, "0")).join(".");

async function endpointsObjects(c, ns) {
  const services = (ns ? await core(c).listNamespacedService({ namespace: ns }) : await core(c).listServiceForAllNamespaces({})).items ?? [];
  const slices = (ns ? await c.api.discoveryv1.listNamespacedEndpointSlice({ namespace: ns }) : await c.api.discoveryv1.listEndpointSliceForAllNamespaces({})).items ?? [];
  const out = [];
  for (const svc of services) {
    const mine = slices.filter((s) => s.metadata?.namespace === svc.metadata.namespace && s.metadata?.labels?.["kubernetes.io/service-name"] === svc.metadata.name);
    if (mine.length === 0 && !svc.spec?.selector) continue;
    const subsets = [];
    for (const s of mine) {
      const addresses = (s.endpoints ?? []).filter((e) => e.conditions?.ready !== false).map((e) => ({ ip: e.addresses[0], ...(e.nodeName ? { nodeName: e.nodeName } : {}), ...(e.targetRef ? { targetRef: e.targetRef } : {}) }));
      if (addresses.length === 0) continue;
      addresses.sort((a, b) => (ipKey(a.ip) < ipKey(b.ip) ? -1 : 1));
      subsets.push({ addresses, ports: (s.ports ?? []).map((p) => ({ ...(p.name ? { name: p.name } : {}), port: p.port, protocol: p.protocol ?? "TCP" })) });
    }
    out.push({
      apiVersion: "v1",
      kind: "Endpoints",
      metadata: { name: svc.metadata.name, namespace: svc.metadata.namespace, creationTimestamp: svc.metadata.creationTimestamp, ...(svc.metadata.labels ? { labels: { ...svc.metadata.labels } } : {}) },
      ...(subsets.length ? { subsets } : {}),
    });
  }
  return out;
}

// A pod's container with a limit and no request has request = limit: the API server writes it
// into every Pod, also into the ones a ReplicaSet makes from a template that has only limits.
// Applied in listItems and readItem below, on the copies kubectl prints from. Not in the type's
// own list/read: one more async step there changes the order in which the cluster's controllers
// and kubectl's next call run, and a cascade delete then waits for a clock nobody steps.
function podRequests(pod) {
  for (const c of pod?.spec?.containers ?? []) {
    const lim = c.resources?.limits;
    if (lim && Object.keys(lim).length) c.resources.requests = { ...lim, ...(c.resources.requests ?? {}) };
  }
  return pod;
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
    // A pod no node has taken has no kubelet to stop it: the API server removes it at once
    // (k3s v1.34.1, 20 Dec 2026: a Pending pod is gone the moment it is deleted). The caller
    // passes the pod it has just read; reading it again here, between two awaits of a cascade,
    // left the delete waiting for a clock nobody was stepping.
    del: (c, ns, name, live) => core(c).deleteNamespacedPod({ namespace: ns, name, ...(live && !live.spec?.nodeName ? { gracePeriodSeconds: 0 } : {}) }),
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
    resource: "endpointslices",
    singular: "endpointslice",
    short: [],
    kind: "EndpointSlice",
    apiVersion: "discovery.k8s.io/v1",
    group: "discovery.k8s.io",
    namespaced: true,
    list: async (c, ns) => ({ items: await sliceViews(c, ns) }),
    read: async (c, ns, name) => {
      const found = (await sliceViews(c, ns)).find((x) => x.metadata.name === name);
      if (!found) throw Object.assign(new Error(`endpointslices.discovery.k8s.io "${name}" not found`), { code: 404, body: { kind: "Status", reason: "NotFound", code: 404, message: `endpointslices.discovery.k8s.io "${name}" not found` } });
      return found;
    },
    del: async (c, ns, name) => {
      const found = (await sliceViews(c, ns)).find((x) => x.metadata.name === name);
      return c.api.discoveryv1.deleteNamespacedEndpointSlice({ namespace: ns, name: found?.[RAW_NAME] ?? name });
    },
  },
  {
    // v1 Endpoints, deprecated in v1.33: Webernetes keeps only EndpointSlices, so an Endpoints
    // object is put together from a Service's slices the way the endpoints controller would
    // (ready addresses, sorted by IP). Read-only.
    resource: "endpoints",
    singular: "endpoints",
    short: ["ep"],
    kind: "Endpoints",
    apiVersion: "v1",
    group: "",
    namespaced: true,
    deprecated: "Warning: v1 Endpoints is deprecated in v1.33+; use discovery.k8s.io/v1 EndpointSlice",
    list: async (c, ns) => ({ items: await endpointsObjects(c, ns) }),
    read: async (c, ns, name) => {
      const found = (await endpointsObjects(c, ns)).find((e) => e.metadata.name === name);
      if (!found) throw Object.assign(new Error(`endpoints "${name}" not found`), { code: 404, body: { kind: "Status", reason: "NotFound", code: 404, message: `endpoints "${name}" not found` } });
      return found;
    },
    del: async () => {
      throw new Error("kubectl-sim: Endpoints are read-only here; delete the Service");
    },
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
    list: async (c, ns) => {
      const l = await (ns ? core(c).listNamespacedEvent({ namespace: ns }) : core(c).listEventForAllNamespaces({}));
      return { ...l, items: (l.items ?? []).map(realEvent) };
    },
    read: async (c, ns, name) => realEvent(await core(c).readNamespacedEvent({ namespace: ns, name })),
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
  ingressType(),
  {
    // one class at most: the controller's own, there when the cluster was made with it. Read-only.
    resource: "ingressclasses",
    singular: "ingressclass",
    short: [],
    kind: "IngressClass",
    apiVersion: "networking.k8s.io/v1",
    group: "networking.k8s.io",
    namespaced: false,
    list: async (c) => ({ items: ingressClasses(c) }),
    read: async (c, _ns, name) => {
      const found = ingressClasses(c).find((x) => x.metadata.name === name);
      if (!found) {
        const e = new Error(`ingressclasses.networking.k8s.io "${name}" not found`);
        e.name = "NotFound";
        throw e;
      }
      return found;
    },
    del: async () => {
      throw new Error("kubectl-sim: the IngressClass belongs to the cluster's own controller and is read-only here");
    },
  },
];

function ingressClasses(c) {
  const ctl = getStore(c).ingressController;
  if (!ctl) return [];
  return [
    {
      apiVersion: "networking.k8s.io/v1",
      kind: "IngressClass",
      metadata: {
        annotations: { "ingressclass.kubernetes.io/is-default-class": "true", "meta.helm.sh/release-name": "traefik", "meta.helm.sh/release-namespace": "kube-system" },
        creationTimestamp: rfc3339(ctl.created),
        generation: 1,
        labels: { "app.kubernetes.io/instance": "traefik-kube-system", "app.kubernetes.io/managed-by": "Helm", "app.kubernetes.io/name": "traefik", "helm.sh/chart": "traefik-34.2.1_up34.2.0" },
        name: ctl.className,
        resourceVersion: "1",
        uid: "sim-ingressclass-1",
      },
      spec: { controller: "traefik.io/ingress-controller" },
    },
  ];
}

// The addresses a k3s cluster answers on: every node's own (its service load balancer listens on
// each node). They are the EXTERNAL-IP of traefik's Service and the ADDRESS of an Ingress.
async function nodeAddresses(c) {
  const nodes = (await core(c).listNode({})).items ?? [];
  return nodes.map((n) => (n.status?.addresses ?? []).find((a) => a.type === "InternalIP")?.address).filter(Boolean);
}

// An Ingress as the API server returns it: with the status its controller writes. traefik takes
// an Ingress of its own class and copies the addresses of its Service into the status, at once
// (ADDRESS was there in the `get` typed right after `create`). An Ingress of a class nobody
// serves, and one with a default backend and no rule, keep an empty status (k3s v1.34.1, 22 Dec 2026).
async function withIngressStatus(c, obj) {
  const ctl = getStore(c).ingressController;
  const served = ctl && obj.spec?.ingressClassName === ctl.className && (obj.spec?.rules ?? []).length > 0;
  const ips = served ? await nodeAddresses(c) : [];
  return { ...obj, status: { loadBalancer: ips.length ? { ingress: ips.map((ip) => ({ ip })) } : {} } };
}

function ingressType() {
  const base = storeType("ingresses", "Ingress");
  return {
    resource: "ingresses",
    singular: "ingress",
    short: ["ing"],
    kind: "Ingress",
    apiVersion: "networking.k8s.io/v1",
    group: "networking.k8s.io",
    namespaced: true,
    ...base,
    list: async (c, ns) => ({ items: await Promise.all((await base.list(c, ns)).items.map((o) => withIngressStatus(c, o))) }),
    read: async (c, ns, name) => withIngressStatus(c, await base.read(c, ns, name)),
  };
}

// traefik's Service is a LoadBalancer one on k3s, with every node's address as its external IP.
async function shownService(c, svc) {
  if (svc?.metadata?.annotations?.[LB_ANNOTATION] === undefined) return svc;
  const ips = await nodeAddresses(c);
  return { ...svc, spec: { ...svc.spec, type: "LoadBalancer" }, status: { loadBalancer: { ingress: ips.map((ip) => ({ ip, ipMode: "VIP" })) } } };
}

// Kinds kubectl knows but this simulator does not, for honest errors.
export const UNSUPPORTED = {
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
  let items = (list.items ?? []).map((o) => ({ ...o, apiVersion: o.apiVersion ?? t.apiVersion, kind: o.kind ?? t.kind }));
  if (t.kind === "Pod") items.forEach(podRequests);
  if (t.kind === "Service") items = await Promise.all(items.map((o) => shownService(cluster, o)));
  items.sort((a, b) => {
    const an = `${a.metadata?.namespace ?? ""}/${a.metadata?.name ?? ""}`;
    const bn = `${b.metadata?.namespace ?? ""}/${b.metadata?.name ?? ""}`;
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
  return items;
}

export async function readItem(cluster, t, ns, name) {
  let o = await t.read(cluster, ns, name);
  if (t.kind === "Pod") podRequests(o);
  if (t.kind === "Service") o = await shownService(cluster, o);
  return { ...o, apiVersion: o.apiVersion ?? t.apiVersion, kind: o.kind ?? t.kind };
}
