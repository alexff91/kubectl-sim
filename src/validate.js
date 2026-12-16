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
  });
  return errs;
}

// Returns the text after `The <Kind> "<name>" is invalid: `, or undefined.
export function validate(obj) {
  const errs = [];
  const name = obj.metadata?.name ?? "";
  if (name && !DNS1123.test(name)) {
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
    errs.push(...podSpecErrors(spec.template?.spec, "spec.template.spec"));
  }
  if (obj.kind === "Pod") errs.push(...podSpecErrors(obj.spec, "spec"));
  if (obj.kind === "Service") {
    const ports = obj.spec?.ports ?? [];
    if (ports.length === 0 && obj.spec?.clusterIP !== "None") errs.push("spec.ports: Required value");
    ports.forEach((p, i) => {
      if (!(p.port >= 1 && p.port <= 65535)) errs.push(`spec.ports[${i}].port: Invalid value: ${p.port ?? 0}: must be between 1 and 65535, inclusive`);
    });
  }
  if (errs.length === 0) return undefined;
  if (errs.length === 1) return errs[0];
  return "[" + errs.join(", ") + "]";
}
