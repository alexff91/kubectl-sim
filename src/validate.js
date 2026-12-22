import { quantityValue, quantityError } from "./quantity.js";
import { canonicalQuantity } from "./describe.js";

// The few API-server validations a learner hits first. Webernetes stores
// what it is given; a real API server rejects these with the messages below
// (k8s.io/kubernetes/pkg/apis/apps/validation, pkg/apis/core/validation).

// How the API server prints a map in "Invalid value: …". Up to v1.33 it was Go's %#v
// (map[string]string{"app":"api"}); v1.34 prints JSON: {"app":"api"} (k3s v1.34.1, 16 Dec 2026).
function goMap(labels) {
  const keys = Object.keys(labels ?? {}).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(labels[k])}`).join(",")}}`;
}

function matches(selector, labels) {
  for (const [k, v] of Object.entries(selector?.matchLabels ?? {})) if ((labels ?? {})[k] !== v) return false;
  for (const e of selector?.matchExpressions ?? []) {
    const has = Object.prototype.hasOwnProperty.call(labels ?? {}, e.key);
    const v = (labels ?? {})[e.key];
    if (e.operator === "In" && !(has && (e.values ?? []).includes(v))) return false;
    if (e.operator === "NotIn" && has && (e.values ?? []).includes(v)) return false;
    if (e.operator === "Exists" && !has) return false;
    if (e.operator === "DoesNotExist" && has) return false;
  }
  return true;
}

const DNS1123 = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;
const DNS1123_LABEL = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

function podSpecErrors(spec, path) {
  const errs = [];
  const containers = spec?.containers ?? [];
  if (containers.length === 0) errs.push(`${path}.containers: Required value`);
  const seen = new Set();
  containers.forEach((c, i) => {
    const p = `${path}.containers[${i}]`;
    if (!c.name) errs.push(`${p}.name: Required value`);
    else if (!DNS1123_LABEL.test(c.name)) {
      errs.push(`${p}.name: Invalid value: "${c.name}": a lowercase RFC 1123 label must consist of lower case alphanumeric characters or '-', and must start and end with an alphanumeric character (e.g. 'my-name',  or '123-abc', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?')`);
    } else if (seen.has(c.name)) errs.push(`${p}.name: Duplicate value: "${c.name}"`);
    seen.add(c.name);
    if (!c.image) errs.push(`${p}.image: Required value`);
    (c.env ?? []).forEach((e, j) => {
      for (const kind of ["configMapKeyRef", "secretKeyRef"]) {
        const ref = e?.valueFrom?.[kind];
        if (!ref) continue;
        if (!ref.name) {
          errs.push(`${p}.env[${j}].valueFrom.${kind}.name: Invalid value: "": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')`);
        }
        if (!ref.key) errs.push(`${p}.env[${j}].valueFrom.${kind}.key: Required value`);
      }
    });
    errs.push(...resourceErrors(c.resources, `${p}.resources`));
    for (const kind of ["livenessProbe", "readinessProbe", "startupProbe"]) errs.push(...probeErrors(c[kind], `${p}.${kind}`, kind));
  });
  return errs;
}

// Requests and limits as the API server checks them (ValidateContainerResourceRequirements; every
// message captured on k3s v1.34.1, 20 Dec 2026): a known resource name, nothing negative, and no
// request above its limit.
const CONTAINER_RESOURCES = /^(cpu|memory|ephemeral-storage|hugepages-.+)$/;
function resourceErrors(resources, path) {
  const errs = [];
  if (!resources || typeof resources !== "object") return errs;
  const lim = resources.limits ?? {};
  const req = resources.requests ?? {};
  for (const [key, list] of [
    ["limits", lim],
    ["requests", req],
  ]) {
    for (const name of Object.keys(list).sort()) {
      const at = `${path}.${key}[${name}]`;
      if (!CONTAINER_RESOURCES.test(name) && !name.includes("/")) {
        errs.push(`${at}: Invalid value: "${name}": must be a standard resource type or fully qualified`);
        errs.push(`${at}: Invalid value: "${name}": must be a standard resource for containers`);
        continue;
      }
      if ((quantityValue(list[name]) ?? 0) < 0) errs.push(`${at}: Invalid value: "${list[name]}": must be greater than or equal to 0`);
    }
  }
  for (const name of Object.keys(req).sort()) {
    if (!(name in lim)) continue;
    const r = quantityValue(req[name]);
    const l = quantityValue(lim[name]);
    if (r !== undefined && l !== undefined && r > l) {
      errs.push(`${path}.requests: Invalid value: "${req[name]}": must be less than or equal to ${name} limit of ${canonicalQuantity(lim[name])}`);
    }
  }
  return errs;
}

// What the API server only warns about, printed by kubectl before "created": memory in
// thousandths of a byte (`128m`, where 128Mi or 128M was meant). k3s v1.34.1, 20 Dec 2026.
export function resourceWarnings(obj) {
  const out = [];
  const [spec, path] = obj?.kind === "Pod" ? [obj.spec, "spec"] : obj?.kind === "Deployment" || obj?.kind === "ReplicaSet" ? [obj.spec?.template?.spec, "spec.template.spec"] : [];
  (Array.isArray(spec?.containers) ? spec.containers : []).forEach((c, i) => {
    const lim = c?.resources?.limits ?? {};
    const req = { ...lim, ...(c?.resources?.requests ?? {}) };
    for (const [key, list] of [
      ["limits", lim],
      ["requests", req],
    ]) {
      const v = quantityValue(list.memory);
      if (v !== undefined && !Number.isInteger(v)) out.push(`${path}.containers[${i}].resources.${key}[memory]: fractional byte value "${list.memory}" is invalid, must be an integer`);
    }
  });
  return out;
}

function containersOf(obj) {
  const spec = obj?.kind === "Pod" ? obj.spec : obj?.kind === "Deployment" || obj?.kind === "ReplicaSet" ? obj.spec?.template?.spec : undefined;
  return Array.isArray(spec?.containers) ? spec.containers : [];
}

// The first quantity that cannot be read at all ("128MB", "128 Mi"): the object is refused before
// any validation. Returns the API server's text, or undefined.
export function quantityDecodeError(obj) {
  for (const c of containersOf(obj)) {
    for (const key of ["limits", "requests"]) {
      const list = c?.resources?.[key];
      if (!list || typeof list !== "object") continue;
      for (const v of Object.values(list)) {
        const e = quantityError(v);
        if (e) return e;
      }
    }
  }
  return undefined;
}

// A probe as the API server checks it (pkg/apis/core/validation validateProbe; every message
// captured on k3s v1.34.1, 19 Dec 2026): exactly one of exec, httpGet, tcpSocket, grpc; a port
// that is a number from 1 to 65535 or a name; no negative numbers; and a liveness or startup
// probe may not ask for more than one success.
function probeErrors(probe, path, kind) {
  if (probe === undefined || probe === null) return [];
  const errs = [];
  const inRange = (n) => Number.isInteger(n) && n >= 1 && n <= 65535;
  let handlers = 0;
  const one = (name) => {
    if (probe[name] === undefined || probe[name] === null) return false;
    if (handlers > 0) errs.push(`${path}.${name}: Forbidden: may not specify more than 1 handler type`);
    handlers++;
    return handlers === 1;
  };
  if (one("exec") && (probe.exec.command ?? []).length === 0) errs.push(`${path}.exec.command: Required value`);
  if (one("httpGet")) {
    const h = probe.httpGet;
    // no path is accepted: the probe then asks for "/" (pod/bad created, k3s v1.34.1, 19 Dec 2026)
    if (typeof h.port !== "string" && !inRange(h.port ?? 0)) errs.push(`${path}.httpGet.port: Invalid value: ${h.port ?? 0}: must be between 1 and 65535, inclusive`);
  }
  if (one("tcpSocket")) {
    const t = probe.tcpSocket;
    if (typeof t.port !== "string" && !inRange(t.port ?? 0)) errs.push(`${path}.tcpSocket.port: Invalid value: ${t.port ?? 0}: must be between 1 and 65535, inclusive`);
  }
  if (one("grpc") && !inRange(probe.grpc.port ?? 0)) errs.push(`${path}.grpc.port: Invalid value: ${probe.grpc.port ?? 0}: must be between 1 and 65535, inclusive`);
  if (handlers === 0) errs.push(`${path}: Required value: must specify a handler type`);
  for (const f of ["initialDelaySeconds", "timeoutSeconds", "periodSeconds", "successThreshold", "failureThreshold"]) {
    if (typeof probe[f] === "number" && probe[f] < 0) errs.push(`${path}.${f}: Invalid value: ${probe[f]}: must be greater than or equal to 0`);
  }
  if (kind !== "readinessProbe" && typeof probe.successThreshold === "number" && probe.successThreshold !== 1 && probe.successThreshold >= 0) {
    errs.push(`${path}.successThreshold: Invalid value: ${probe.successThreshold}: must be 1`);
  }
  return errs;
}

const DNS1035_LABEL = /^[a-z]([-a-z0-9]*[a-z0-9])?$/;
export const SERVICE_TYPES = ["ClusterIP", "ExternalName", "LoadBalancer", "NodePort"];
// The fields of a Service's spec, for the API server's strict decoding ("unknown field").
export const SERVICE_SPEC_FIELDS = ["allocateLoadBalancerNodePorts", "clusterIP", "clusterIPs", "externalIPs", "externalName", "externalTrafficPolicy", "healthCheckNodePort", "internalTrafficPolicy", "ipFamilies", "ipFamilyPolicy", "loadBalancerClass", "loadBalancerIP", "loadBalancerSourceRanges", "ports", "publishNotReadyAddresses", "selector", "sessionAffinity", "sessionAffinityConfig", "trafficDistribution", "type"];
const SERVICE_PORT_FIELDS = ["appProtocol", "name", "nodePort", "port", "protocol", "targetPort"];

// The API server decodes strictly: a field it does not know is a BadRequest, before any
// validation. Returns the unknown fields of a Service, as "spec.selektor".
const ENV_SOURCE_FIELDS = ["configMapKeyRef", "fieldRef", "fileKeyRef", "resourceFieldRef", "secretKeyRef"];
const ENV_FROM_FIELDS = ["configMapRef", "prefix", "secretRef"];
// the env part of a pod spec: valueFrom.configMapRef and envFrom[].configMapKeyRef are the two
// mix-ups people make (k3s v1.34.1, 18 Dec 2026)
const PROBES = ["livenessProbe", "readinessProbe", "startupProbe"];
const PROBE_FIELDS = ["exec", "failureThreshold", "grpc", "httpGet", "initialDelaySeconds", "periodSeconds", "successThreshold", "tcpSocket", "terminationGracePeriodSeconds", "timeoutSeconds"];
const HANDLER_FIELDS = { exec: ["command"], httpGet: ["host", "httpHeaders", "path", "port", "scheme"], tcpSocket: ["host", "port"], grpc: ["port", "service"] };
// a probe written one level too high (under spec instead of under the container), `httpget` for
// httpGet, `periodseconds`: the two mix-ups of probes (k3s v1.34.1, 19 Dec 2026)
function unknownProbeFields(spec, path) {
  const out = [];
  if (spec && typeof spec === "object") for (const k of PROBES) if (k in spec) out.push(`${path}.${k}`);
  (Array.isArray(spec?.containers) ? spec.containers : []).forEach((c, i) => {
    for (const kind of PROBES) {
      const probe = c?.[kind];
      if (!probe || typeof probe !== "object") continue;
      for (const k of Object.keys(probe)) {
        if (!PROBE_FIELDS.includes(k)) out.push(`${path}.containers[${i}].${kind}.${k}`);
        else if (HANDLER_FIELDS[k] && probe[k] && typeof probe[k] === "object") {
          for (const f of Object.keys(probe[k])) if (!HANDLER_FIELDS[k].includes(f)) out.push(`${path}.containers[${i}].${kind}.${k}.${f}`);
        }
      }
    }
  });
  return out;
}

function unknownEnvFields(spec, path) {
  const out = unknownProbeFields(spec, path);
  (Array.isArray(spec?.containers) ? spec.containers : []).forEach((c, i) => {
    (Array.isArray(c?.env) ? c.env : []).forEach((e, j) => {
      for (const k of Object.keys(e?.valueFrom ?? {})) if (!ENV_SOURCE_FIELDS.includes(k)) out.push(`${path}.containers[${i}].env[${j}].valueFrom.${k}`);
    });
    (Array.isArray(c?.envFrom) ? c.envFrom : []).forEach((e, j) => {
      for (const k of Object.keys(e ?? {})) if (!ENV_FROM_FIELDS.includes(k)) out.push(`${path}.containers[${i}].envFrom[${j}].${k}`);
    });
    // `limit:` for limits, `request:` for requests (k3s v1.34.1, 20 Dec 2026)
    if (c?.resources && typeof c.resources === "object") {
      for (const k of Object.keys(c.resources)) if (!["claims", "limits", "requests"].includes(k)) out.push(`${path}.containers[${i}].resources.${k}`);
    }
  });
  return out;
}

// What the API server cannot decode at all, before any validation: a number or a bool where the
// field is a string (YAML `SIZE: 3`, `value: true`), and Secret data that is not base64.
// Returns the text after "cannot be handled as a <Kind>: ", or undefined.
// Captured on k3s v1.34.1, 18 Dec 2026, for a Pod, a ConfigMap and a Secret.
const jsonType = (v) => (typeof v === "number" ? "number" : typeof v === "boolean" ? "bool" : undefined);
export function decodeError(obj) {
  if (obj?.kind === "ConfigMap") {
    for (const v of Object.values(obj.data ?? {})) if (jsonType(v)) return `json: cannot unmarshal ${jsonType(v)} into Go struct field ConfigMap.data of type string`;
  }
  if (obj?.kind === "Secret") {
    for (const v of Object.values(obj.data ?? {})) {
      if (jsonType(v)) return `json: cannot unmarshal ${jsonType(v)} into Go struct field Secret.data of type []uint8`;
      const at = base64ErrorAt(String(v ?? ""));
      if (at !== undefined) return `illegal base64 data at input byte ${at}`;
    }
    for (const v of Object.values(obj.stringData ?? {})) if (jsonType(v)) return `json: cannot unmarshal ${jsonType(v)} into Go struct field Secret.stringData of type string`;
  }
  if (obj?.kind === "Pod") {
    for (const c of Array.isArray(obj.spec?.containers) ? obj.spec.containers : []) {
      for (const e of Array.isArray(c?.env) ? c.env : []) if (jsonType(e?.value)) return `json: cannot unmarshal ${jsonType(e.value)} into Go struct field EnvVar.spec.containers.env.value of type string`;
    }
  }
  if (obj?.kind === "Ingress") return ingressDecodeError(obj);
  return quantityDecodeError(obj);
}

// Where Go's base64.StdEncoding gives up, as in "illegal base64 data at input byte 4": at a
// character outside the alphabet, or at the start of a last group that is not four characters
// long ("s3cret": byte 4; "abc123!": byte 6; "password" decodes). undefined = valid.
export function base64ErrorAt(text) {
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const chars = [];
  for (let i = 0; i < text.length; i++) if (text[i] !== "\n" && text[i] !== "\r") chars.push([text[i], i]);
  for (let g = 0; g < chars.length; g += 4) {
    const group = chars.slice(g, g + 4);
    for (let j = 0; j < group.length; j++) {
      const [ch, at] = group[j];
      if (ch === "=") {
        // padding: only as the 3rd and 4th, or the 4th, character of the last group
        const rest = group.slice(j).every(([c]) => c === "=");
        if (j < 2 || !rest || group.length !== 4 || g + 4 !== chars.length) return at;
        break;
      }
      if (!ALPHABET.includes(ch)) return at;
    }
    if (group.length < 4) return group[0][1];
  }
  return undefined;
}

// An Ingress written the way networking.k8s.io/v1beta1 had it (serviceName, servicePort) is the
// usual one: unknown fields, named with their whole path (k3s v1.34.1, 22 Dec 2026).
const INGRESS_BACKEND_FIELDS = ["resource", "service"];
const INGRESS_PATH_FIELDS = ["backend", "path", "pathType"];
function ingressPaths(obj, visit) {
  const spec = obj?.spec && typeof obj.spec === "object" ? obj.spec : {};
  (Array.isArray(spec.rules) ? spec.rules : []).forEach((r, i) => {
    (Array.isArray(r?.http?.paths) ? r.http.paths : []).forEach((p, j) => visit(p ?? {}, `spec.rules[${i}].http.paths[${j}]`));
  });
}
function unknownIngressFields(obj) {
  const out = [];
  const spec = obj?.spec && typeof obj.spec === "object" ? obj.spec : {};
  for (const k of Object.keys(spec)) if (!["defaultBackend", "ingressClassName", "rules", "tls"].includes(k)) out.push(`spec.${k}`);
  (Array.isArray(spec.rules) ? spec.rules : []).forEach((r, i) => {
    for (const k of Object.keys(r ?? {})) if (!["host", "http"].includes(k)) out.push(`spec.rules[${i}].${k}`);
  });
  ingressPaths(obj, (p, at) => {
    for (const k of Object.keys(p)) if (!INGRESS_PATH_FIELDS.includes(k)) out.push(`${at}.${k}`);
    const b = p.backend && typeof p.backend === "object" ? p.backend : {};
    for (const k of Object.keys(b)) if (!INGRESS_BACKEND_FIELDS.includes(k)) out.push(`${at}.backend.${k}`);
    const svc = b.service && typeof b.service === "object" ? b.service : {};
    for (const k of Object.keys(svc)) if (!["name", "port"].includes(k)) out.push(`${at}.backend.service.${k}`);
    const port = svc.port && typeof svc.port === "object" ? svc.port : {};
    for (const k of Object.keys(port)) if (!["name", "number"].includes(k)) out.push(`${at}.backend.service.port.${k}`);
  });
  return out;
}
function ingressDecodeError(obj) {
  let found;
  const FIELD = "spec.rules.IngressRuleValue.http.paths.backend.service.port";
  ingressPaths(obj, (p) => {
    const port = p.backend?.service?.port;
    if (found || port === undefined || port === null) return;
    const kind = (v) => (typeof v === "number" ? "number" : typeof v === "string" ? "string" : typeof v === "boolean" ? "bool" : undefined);
    if (typeof port !== "object") found = `json: cannot unmarshal ${kind(port)} into Go struct field IngressServiceBackend.${FIELD} of type v1.ServiceBackendPort`;
    else if (port.number !== undefined && typeof port.number !== "number") found = `json: cannot unmarshal ${kind(port.number)} into Go struct field ServiceBackendPort.${FIELD}.number of type int32`;
    else if (port.name !== undefined && typeof port.name !== "string") found = `json: cannot unmarshal ${kind(port.name)} into Go struct field ServiceBackendPort.${FIELD}.name of type string`;
  });
  return found;
}

export function unknownFields(obj) {
  const out = [];
  if (obj?.kind === "Ingress") return unknownIngressFields(obj);
  if (obj?.kind === "Pod") return unknownEnvFields(obj.spec, "spec");
  if (obj?.kind === "Deployment" || obj?.kind === "ReplicaSet") {
    // a figure written one level too high (strategy.maxSurge) is an unknown field, not a setting
    const st = obj.kind === "Deployment" && obj.spec?.strategy && typeof obj.spec.strategy === "object" ? obj.spec.strategy : null;
    if (st) {
      for (const k of Object.keys(st)) if (!["type", "rollingUpdate"].includes(k)) out.push(`spec.strategy.${k}`);
      if (st.rollingUpdate && typeof st.rollingUpdate === "object") for (const k of Object.keys(st.rollingUpdate)) if (!["maxSurge", "maxUnavailable"].includes(k)) out.push(`spec.strategy.rollingUpdate.${k}`);
    }
    return [...out, ...unknownEnvFields(obj.spec?.template?.spec, "spec.template.spec")];
  }
  if (obj?.kind !== "Service" || !obj.spec || typeof obj.spec !== "object") return out;
  for (const k of Object.keys(obj.spec)) if (!SERVICE_SPEC_FIELDS.includes(k)) out.push(`spec.${k}`);
  (Array.isArray(obj.spec.ports) ? obj.spec.ports : []).forEach((p, i) => {
    for (const k of Object.keys(p ?? {})) if (!SERVICE_PORT_FIELDS.includes(k)) out.push(`spec.ports[${i}].${k}`);
  });
  return out;
}

function serviceErrors(obj) {
  const errs = [];
  const spec = obj.spec ?? {};
  const type = spec.type ?? "ClusterIP";
  if (!SERVICE_TYPES.includes(type)) {
    // ValidateService returns at once on a type it does not know
    return [`spec.type: Unsupported value: "${type}": supported values: ${SERVICE_TYPES.map((t) => `"${t}"`).join(", ")}`];
  }
  const ports = spec.ports ?? [];
  if (ports.length === 0 && spec.clusterIP !== "None" && type !== "ExternalName") errs.push("spec.ports: Required value");
  const inRange = (n) => Number.isInteger(n) && n >= 1 && n <= 65535;
  ports.forEach((p, i) => {
    if (!inRange(p.port)) errs.push(`spec.ports[${i}].port: Invalid value: ${p.port ?? 0}: must be between 1 and 65535, inclusive`);
    if (typeof p.targetPort === "number" && !inRange(p.targetPort)) errs.push(`spec.ports[${i}].targetPort: Invalid value: ${p.targetPort}: must be between 1 and 65535, inclusive`);
    if (p.nodePort !== undefined && p.nodePort !== 0) {
      if (type === "ClusterIP") errs.push(`spec.ports[${i}].nodePort: Forbidden: may not be used when \`type\` is 'ClusterIP'`);
      else if (!(Number.isInteger(p.nodePort) && p.nodePort >= 30000 && p.nodePort <= 32767)) {
        errs.push(`spec.ports[${i}].nodePort: Invalid value: ${p.nodePort}: provided port is not in the valid range. The range of valid ports is 30000-32767`);
      }
    }
  });
  return errs;
}

// ValidateDeploymentStrategy and ValidateRollingUpdateDeployment (pkg/apis/apps/validation). Every
// message here was captured on k3s v1.34.1, 21 Dec 2026: both figures 0, a word for a figure,
// 150%, -1, a type that does not exist, and rollingUpdate beside `type: Recreate`.
function strategyErrors(strategy) {
  if (!strategy || typeof strategy !== "object") return [];
  const at = "spec.strategy";
  const type = strategy.type ?? "RollingUpdate";
  const ru = strategy.rollingUpdate;
  if (type === "Recreate") return ru !== undefined && ru !== null ? [`${at}.rollingUpdate: Forbidden: may not be specified when strategy \`type\` is 'Recreate'`] : [];
  if (type !== "RollingUpdate") {
    const shown = ru === undefined || ru === null ? "null" : JSON.stringify({ MaxUnavailable: ru.maxUnavailable ?? null, MaxSurge: ru.maxSurge ?? null });
    return [`${at}: Unsupported value: {"Type":${JSON.stringify(type)},"RollingUpdate":${shown}}: supported values: "Recreate", "RollingUpdate"`];
  }
  const errs = [];
  const show = (v) => (typeof v === "string" ? `"${v}"` : String(v));
  const amount = (v) => (typeof v === "string" ? (/^[0-9]+%$/.test(v) ? Number(v.slice(0, -1)) : NaN) : Number(v));
  const one = (v, path) => {
    if (typeof v === "string") {
      if (!/^[0-9]+%$/.test(v)) errs.push(`${path}: Invalid value: "${v}": a valid percent string must be a numeric string followed by an ending '%' (e.g. '1%',  or '93%', regex used for validation is '[0-9]+%')`);
    } else if (typeof v === "number" && v < 0) errs.push(`${path}: Invalid value: ${v}: must be greater than or equal to 0`);
  };
  const unavailable = ru?.maxUnavailable ?? "25%";
  const surge = ru?.maxSurge ?? "25%";
  one(unavailable, `${at}.rollingUpdate.maxUnavailable`);
  one(surge, `${at}.rollingUpdate.maxSurge`);
  if (amount(unavailable) === 0 && amount(surge) === 0) errs.push(`${at}.rollingUpdate.maxUnavailable: Invalid value: ${show(unavailable)}: may not be 0 when \`maxSurge\` is 0`);
  if (typeof unavailable === "string" && amount(unavailable) > 100) errs.push(`${at}.rollingUpdate.maxUnavailable: Invalid value: "${unavailable}": must not be greater than 100%`);
  return errs;
}

// ValidateIngress, in the API server's words (k3s v1.34.1, 22 Dec 2026).
const SUBDOMAIN_RULE =
  "a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')";
const LABEL_1035_RULE =
  "a DNS-1035 label must consist of lower case alphanumeric characters or '-', start with an alphabetic character, and end with an alphanumeric character (e.g. 'my-name',  or 'abc-123', regex used for validation is '[a-z]([-a-z0-9]*[a-z0-9])?')";
export const INGRESS_PATH_TYPES = ["Exact", "ImplementationSpecific", "Prefix"];
function ingressBackendErrors(backend, at) {
  const errs = [];
  if (!backend || typeof backend !== "object" || (!backend.service && !backend.resource)) return [`${at}: Invalid value: "": resource or service backend is required`];
  if (!backend.service) return errs;
  const name = backend.service.name ?? "";
  if (!name) errs.push(`${at}.service.name: Required value`);
  else if (!DNS1035_LABEL.test(name)) errs.push(`${at}.service.name: Invalid value: "${name}": ${LABEL_1035_RULE}`);
  const port = backend.service.port ?? {};
  const hasName = typeof port.name === "string" && port.name !== "";
  const hasNumber = typeof port.number === "number" && port.number !== 0;
  if (hasName && hasNumber) errs.push(`${at}: Invalid value: "": cannot set both port name & port number`);
  else if (!hasName && !hasNumber) errs.push(`${at}: Required value: port name or number is required`);
  else if (hasNumber && (port.number < 1 || port.number > 65535)) errs.push(`${at}.service.port.number: Invalid value: ${port.number}: must be between 1 and 65535, inclusive`);
  return errs;
}
function ingressErrors(obj) {
  const errs = [];
  const spec = obj.spec ?? {};
  const rules = Array.isArray(spec.rules) ? spec.rules : [];
  if (rules.length === 0 && !spec.defaultBackend) return ["spec: Invalid value: null: either `defaultBackend` or `rules` must be specified"];
  if (spec.defaultBackend) errs.push(...ingressBackendErrors(spec.defaultBackend, "spec.defaultBackend"));
  rules.forEach((r, i) => {
    const host = r?.host ?? "";
    if (host) {
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) errs.push(`spec.rules[${i}].host: Invalid value: "${host}": must be a DNS name, not an IP address`);
      else if (!DNS1123.test(host.startsWith("*.") ? host.slice(2) : host)) errs.push(`spec.rules[${i}].host: Invalid value: "${host}": ${SUBDOMAIN_RULE}`);
    }
    (Array.isArray(r?.http?.paths) ? r.http.paths : []).forEach((p, j) => {
      const at = `spec.rules[${i}].http.paths[${j}]`;
      const type = p?.pathType;
      if (type === undefined || type === null || type === "") errs.push(`${at}.pathType: Required value: pathType must be specified`);
      else if (!INGRESS_PATH_TYPES.includes(type)) errs.push(`${at}.pathType: Unsupported value: "${type}": supported values: ${INGRESS_PATH_TYPES.map((t) => `"${t}"`).join(", ")}`);
      else {
        const path = p?.path ?? "";
        // ImplementationSpecific may leave the path out; Exact and Prefix need one that starts with /
        if (!(type === "ImplementationSpecific" && path === "") && !String(path).startsWith("/")) errs.push(`${at}.path: Invalid value: "${path}": must be an absolute path`);
      }
      errs.push(...ingressBackendErrors(p?.backend, `${at}.backend`));
    });
  });
  return errs;
}

// Returns the text after `The <Kind> "<name>" is invalid: `, or undefined. One cause is printed
// on the same line, several as a list of "* cause" lines (kubectl v1.34, k3s 17 Dec 2026).
export function validate(obj) {
  const errs = [];
  const name = obj.metadata?.name ?? "";
  if (obj.kind === "Service") {
    if (name && !DNS1035_LABEL.test(name)) {
      errs.push(`metadata.name: Invalid value: "${name}": a DNS-1035 label must consist of lower case alphanumeric characters or '-', start with an alphabetic character, and end with an alphanumeric character (e.g. 'my-name',  or 'abc-123', regex used for validation is '[a-z]([-a-z0-9]*[a-z0-9])?')`);
    }
  } else if (name && !DNS1123.test(name)) {
    errs.push(`metadata.name: Invalid value: "${name}": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')`);
  }
  if (obj.kind === "Deployment" || obj.kind === "ReplicaSet") {
    const spec = obj.spec ?? {};
    const sel = spec.selector;
    const empty = !sel || (Object.keys(sel.matchLabels ?? {}).length === 0 && (sel.matchExpressions ?? []).length === 0);
    if (empty) errs.push("spec.selector: Required value");
    const labels = spec.template?.metadata?.labels;
    if (!empty && !matches(sel, labels)) {
      errs.push(`spec.template.metadata.labels: Invalid value: ${goMap(labels)}: \`selector\` does not match template \`labels\``);
    }
    if (spec.replicas !== undefined && spec.replicas < 0) {
      errs.push(`spec.replicas: Invalid value: ${spec.replicas}: must be greater than or equal to 0`);
    }
    if (obj.kind === "Deployment") errs.push(...strategyErrors(spec.strategy));
    errs.push(...podSpecErrors(spec.template?.spec, "spec.template.spec"));
  }
  if (obj.kind === "Pod") errs.push(...podSpecErrors(obj.spec, "spec"));
  if (obj.kind === "Service") errs.push(...serviceErrors(obj));
  if (obj.kind === "Ingress") errs.push(...ingressErrors(obj));
  if (errs.length === 0) return undefined;
  if (errs.length === 1) return errs[0];
  return "\n" + errs.map((e) => `* ${e}`).join("\n");
}
