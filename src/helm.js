// `helm`, the part of Helm v4 a first chart needs, on the same simulated cluster as kubectl.
//
// Every message and table below was printed by a real helm v4.3.3 against k3s v1.34.1 on
// 25 Dec 2026 (test/capture-k3s-l9.real.js); what was not captured is said so where it is
// written. Releases are kept the way Helm keeps them: one Secret per revision,
// `sh.helm.release.v1.<name>.v<revision>`, type helm.sh/release.v1, with the labels name,
// owner, status, version and modifiedAt. Their data is this simulator's own JSON, not Helm's
// gzip.
//
// Not here: repositories, `helm create`, `helm package`, dependencies, hooks, tests, NOTES.txt,
// `_helpers.tpl` with `define`/`include`, `range`, `--dry-run`, `--generate-name`, `--atomic`.

import * as yaml from "./yaml.js";
import { render, TemplateError, Int } from "./gotemplate.js";
import { findType, findTypeByKind, isNotFound, encodeBase64, listItems } from "./resources.js";

export const HELM_VERSION = 'version.BuildInfo{Version:"v4.3.3", GitCommit:"cd79a8946f4c14b5c153fe988f14d0b2fe32f11c", GitTreeState:"clean", GoVersion:"go1.27.4", KubeClientVersion:"v1.37"}';

class HelmError extends Error {
  constructor(message, opts = {}) {
    super(message);
    this.pre = opts.pre ?? ""; // lines Helm 4 logs before "Error:" (level=ERROR …, level=WARN …)
    this.parse = Boolean(opts.parse);
    this.conflict = Boolean(opts.conflict);
  }
}

// Helm's install order (pkg/release/util/kind_sorter.go): a Service goes in before the
// Deployment that its pods sit behind.
const INSTALL_ORDER = [
  "PriorityClass", "Namespace", "NetworkPolicy", "ResourceQuota", "LimitRange", "PodSecurityPolicy", "PodDisruptionBudget",
  "ServiceAccount", "Secret", "SecretList", "ConfigMap", "StorageClass", "PersistentVolume", "PersistentVolumeClaim",
  "CustomResourceDefinition", "ClusterRole", "ClusterRoleList", "ClusterRoleBinding", "ClusterRoleBindingList", "Role",
  "RoleList", "RoleBinding", "RoleBindingList", "Service", "DaemonSet", "Pod", "ReplicationController", "ReplicaSet",
  "Deployment", "HorizontalPodAutoscaler", "StatefulSet", "Job", "CronJob", "IngressClass", "Ingress", "APIService",
];

// ---------- the command line ----------

const BOOL = new Set(["install", "reuse-values", "reset-values", "wait", "all", "all-namespaces", "debug", "failed", "deployed", "superseded"]);
const SHORT = { n: "namespace", f: "values", A: "all-namespaces" };
const KNOWN = new Set(["set", "values", "namespace", "timeout", "max", ...BOOL]);

function parseArgs(args) {
  const flags = { set: [], values: [] };
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      let [name, value] = a.slice(2).split(/=(.*)/s);
      if (!KNOWN.has(name)) throw new HelmError(`unknown flag: --${name}`);
      if (BOOL.has(name)) {
        flags[name] = value === undefined ? true : value !== "false";
        continue;
      }
      if (value === undefined) {
        if (i + 1 >= args.length) throw new HelmError(`flag needs an argument: --${name}`);
        value = args[++i];
      }
      if (name === "set" || name === "values") flags[name].push(value);
      else flags[name] = value;
      continue;
    }
    if (a.startsWith("-") && a.length > 1) {
      const c = a[1];
      const name = SHORT[c];
      if (!name) throw new HelmError(`unknown shorthand flag: '${c}' in ${a}`);
      if (BOOL.has(name)) {
        flags[name] = true;
        continue;
      }
      let value = a.length > 2 ? a.slice(2).replace(/^=/, "") : args[++i];
      if (value === undefined) throw new HelmError(`flag needs an argument: '${c}' in -${c}`);
      if (name === "values") flags.values.push(value);
      else flags[name] = value;
      continue;
    }
    positional.push(a);
  }
  return { flags, positional };
}

// --set a.b=c,d=e: strvals' typedVal — true/false/null, an int64 unless it starts with 0,
// otherwise a string ("007" stays "007")
function typedVal(s) {
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (/^null$/i.test(s)) return null;
  if (s === "0") return Int(0);
  if (s.length && s[0] !== "0" && /^[-+]?[0-9]+$/.test(s)) return Int(Number(s));
  return s;
}

function parseSet(text, into) {
  for (const pair of text.split(/,(?![^{]*\})/)) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    if (eq < 0) throw new HelmError(`failed parsing --set data: key "${pair}" has no value`);
    const path = pair.slice(0, eq).split(".");
    let o = into;
    for (const k of path.slice(0, -1)) {
      if (!o[k] || typeof o[k] !== "object" || Array.isArray(o[k]) || "__int" in o[k]) o[k] = {};
      o = o[k];
    }
    o[path.at(-1)] = typedVal(pair.slice(eq + 1));
  }
  return into;
}

const isMap = (v) => v && typeof v === "object" && !Array.isArray(v) && !("__int" in v);

// Helm's coalesce: maps merge key by key, a null removes the key
function merge(base, over) {
  const out = structuredClone(base ?? {});
  for (const [k, v] of Object.entries(over ?? {})) {
    if (v === null) delete out[k];
    else if (isMap(v) && isMap(out[k])) out[k] = merge(out[k], v);
    else out[k] = structuredClone(v);
  }
  return out;
}
// user-supplied values keep their nulls until they meet the chart's
function overlay(base, over) {
  const out = structuredClone(base ?? {});
  for (const [k, v] of Object.entries(over ?? {})) {
    if (isMap(v) && isMap(out[k])) out[k] = overlay(out[k], v);
    else out[k] = structuredClone(v);
  }
  return out;
}

// values as YAML prints them: int64 markers become plain numbers
const plain = (v) => (Array.isArray(v) ? v.map(plain) : isMap(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v && typeof v === "object" && "__int" in v ? v.__int : v);

// ---------- charts ----------

const norm = (p) => String(p).replace(/^\.\//, "").replace(/\/+$/, "");

async function loadChart(state, path) {
  const dir = norm(path);
  const fs = state.fs;
  const files = (fs.listDir ? await fs.listDir(dir) : []).filter((f) => f.startsWith(dir + "/"));
  const chartYaml = await fs.readFile(dir + "/Chart.yaml");
  if (chartYaml === undefined) {
    if (files.length === 0) throw new HelmError(`path "${path}" not found`);
    throw new HelmError(`Chart.yaml file is missing`); // not captured: Helm's loader message
  }
  let meta;
  try {
    meta = yaml.parse(chartYaml) ?? {};
  } catch (e) {
    throw new HelmError(`cannot load Chart.yaml: error converting YAML to JSON: ${e.message}`);
  }
  const valuesText = (await fs.readFile(dir + "/values.yaml")) ?? "";
  let values;
  try {
    values = yaml.parse(valuesText) ?? {};
  } catch (e) {
    throw new HelmError(`cannot load values.yaml: error converting YAML to JSON: ${e.message}`);
  }
  const templates = [];
  for (const f of files.sort()) {
    const rel = f.slice(dir.length + 1);
    if (!rel.startsWith("templates/")) continue;
    const base = rel.split("/").at(-1);
    if (base.startsWith("_") || base === "NOTES.txt") continue;
    templates.push({ name: `${meta.name}/${rel}`, text: await fs.readFile(f) });
  }
  return { path, dir, meta, chartYaml, valuesText, values, templates };
}

async function userValues(state, flags) {
  let v = {};
  for (const f of flags.values) {
    const text = await state.fs.readFile(norm(f));
    if (text === undefined) throw new HelmError(`open ${f}: no such file or directory`);
    v = overlay(v, yaml.parse(text) ?? {});
  }
  for (const s of flags.set) v = overlay(v, parseSet(s, {}));
  return v;
}

// YAML 1.1, as Helm's YAML library reads a manifest: an unquoted yes/no/on/off/y/n is a boolean
function yaml11(text) {
  return text.replace(/^(\s*(?:- )?[^\s:#][^:#]*:[ \t]+)(yes|Yes|YES|on|On|ON|y|Y|no|No|NO|off|Off|OFF|n|N)[ \t]*$/gm, (m, head, w) => head + (/^(yes|on|y)$/i.test(w) ? "true" : "false"));
}

function renderChart(chart, releaseName, namespace, values, revision) {
  const data = {
    Values: values,
    Release: { Name: releaseName, Namespace: namespace, Revision: Int(revision), IsInstall: revision === 1, IsUpgrade: revision > 1, Service: "Helm" },
    Chart: { Name: chart.meta.name, Version: chart.meta.version, AppVersion: chart.meta.appVersion, ...chart.meta },
    Capabilities: { KubeVersion: { Version: "v1.34.1+k3s1", Major: "1", Minor: "34" } },
  };
  const docs = [];
  for (const t of chart.templates) {
    let out;
    try {
      out = render(t.text, t.name, data);
    } catch (e) {
      if (!(e instanceof TemplateError)) throw e;
      // "template: shop/templates/deployment.yaml:6: unexpected …" → "parse error at (…:6): unexpected …"
      const m = /^template: ([^:]+:\d+): ([\s\S]*)$/.exec(e.message);
      throw new HelmError(m && e.kind === "parse" ? `parse error at (${m[1]}): ${m[2]}` : m ? `template: ${m[1]}: ${m[2]}` : e.message, { parse: true });
    }
    for (const piece of out.trim().split(/(?:^|\s*\n)---\s*/)) {
      const content = piece.trim();
      if (!content) continue;
      let obj;
      try {
        obj = yaml.parse(yaml11(content));
      } catch (e) {
        throw new HelmError(`YAML parse error on ${t.name}: error converting YAML to JSON: ${e.message}`);
      }
      if (!obj || typeof obj !== "object") continue;
      docs.push({ source: t.name, content, obj });
    }
  }
  const rank = (k) => {
    const i = INSTALL_ORDER.indexOf(k);
    return i < 0 ? INSTALL_ORDER.length : i;
  };
  docs.sort((a, b) => rank(a.obj.kind) - rank(b.obj.kind));
  const manifest = docs.map((d) => `---\n# Source: ${d.source}\n${d.content}\n\n`).join("");
  return { docs, manifest };
}

// ---------- releases, stored as Secrets ----------

const LAST_APPLIED = "kubectl.kubernetes.io/last-applied-configuration";
const secretName = (name, v) => `sh.helm.release.v1.${name}.v${v}`;

async function releases(state, namespace) {
  const t = findType("secrets");
  const list = await listItems(state.cluster, t, namespace);
  return list
    .filter((s) => s.type === "helm.sh/release.v1" && s.metadata?.labels?.owner === "helm")
    .map((s) => {
      try {
        return JSON.parse(decodeBase64(s.data?.release ?? ""));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.version - b.version);
}

function decodeBase64(s) {
  const bin = typeof atob === "function" ? atob(s) : Buffer.from(s, "base64").toString("binary");
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

async function history(state, namespace, name) {
  return (await releases(state, namespace)).filter((r) => r.name === name);
}

async function saveRelease(state, rel) {
  const t = findType("secrets");
  const body = { ...rel };
  delete body._t;
  const obj = {
    apiVersion: "v1",
    kind: "Secret",
    type: "helm.sh/release.v1",
    metadata: {
      name: secretName(rel.name, rel.version),
      namespace: rel.namespace,
      labels: { modifiedAt: String(Math.floor(rel.modified / 1000)), name: rel.name, owner: "helm", status: rel.status, version: String(rel.version) },
    },
    data: { release: encodeBase64(JSON.stringify(body)) },
  };
  let exists = true;
  try {
    const live = await t.read(state.cluster, rel.namespace, obj.metadata.name);
    obj.metadata.resourceVersion = live.metadata.resourceVersion;
  } catch (e) {
    if (!isNotFound(e)) throw e;
    exists = false;
  }
  if (exists) await t.replace(state.cluster, rel.namespace, obj);
  else await t.create(state.cluster, rel.namespace, obj);
}

// ---------- the cluster side ----------

function ssaTypeError(obj) {
  // the two a first chart meets, in the words of the API server's server-side apply
  if (obj.kind === "Deployment" || obj.kind === "StatefulSet" || obj.kind === "ReplicaSet") {
    const r = obj.spec?.replicas;
    if (r !== undefined && r !== null && typeof r !== "number") return `.spec.replicas: expected numeric (int or float), got ${typeof r === "boolean" ? "bool" : "string"}`;
    for (const c of obj.spec?.template?.spec?.containers ?? []) {
      for (const e of c.env ?? []) {
        if (typeof e.value === "boolean") return `.spec.template.spec.containers[name="${c.name}"].env[name="${e.name}"].value: expected string, got &value.valueUnstructured{Value:${e.value}}`;
      }
    }
  }
  return null;
}

// An object of the same name made without Helm: the install stops before anything is created,
// and no release is recorded (helm v4.3.3, 25 Dec 2026)
async function ownershipError(state, rel, docs) {
  for (const d of docs) {
    const t = findTypeByKind(d.obj.kind, d.obj.apiVersion);
    if (!t) continue;
    const namespace = t.namespaced ? d.obj.metadata?.namespace ?? rel.namespace : undefined;
    const name = d.obj.metadata?.name;
    const live = await t.read(state.cluster, namespace, name).catch(() => null);
    if (live && live.metadata?.annotations?.["meta.helm.sh/release-name"] !== rel.name) {
      return `unable to continue with install: ${t.kind} "${name}" in namespace "${namespace}" exists and cannot be imported into the current release: invalid ownership metadata; label validation error: missing key "app.kubernetes.io/managed-by": must be set to "Helm"; annotation validation error: missing key "meta.helm.sh/release-name": must be set to "${rel.name}"; annotation validation error: missing key "meta.helm.sh/release-namespace": must be set to "${rel.namespace}"`;
    }
  }
  return null;
}

function owned(obj, rel) {
  const o = structuredClone(obj);
  o.metadata = { ...(o.metadata ?? {}) };
  o.metadata.labels = { ...(o.metadata.labels ?? {}), "app.kubernetes.io/managed-by": "Helm" };
  o.metadata.annotations = { ...(o.metadata.annotations ?? {}), "meta.helm.sh/release-name": rel.name, "meta.helm.sh/release-namespace": rel.namespace };
  return o;
}

const objKey = (o, namespace) => `${o.kind}/${o.metadata?.namespace ?? namespace}/${o.metadata?.name}`;

async function applyDocs(state, k, rel, docs, oldDocs) {
  for (const d of docs) {
    const t = findTypeByKind(d.obj.kind, d.obj.apiVersion);
    if (!t) throw new HelmError(`resource mapping not found for name: "${d.obj.metadata?.name ?? ""}" namespace: "" from "": no matches for kind "${d.obj.kind}" in version "${d.obj.apiVersion}"\nensure CRDs are installed first`);
    const namespace = t.namespaced ? d.obj.metadata?.namespace ?? rel.namespace : undefined;
    const name = d.obj.metadata?.name;
    const where = `${namespace ?? ""}/${name} ${d.obj.apiVersion}, Kind=${d.obj.kind}`;
    const typeErr = ssaTypeError(d.obj);
    if (typeErr) throw new HelmError(`server-side apply failed for object ${where}: failed to create typed patch object (${namespace}/${name}; ${d.obj.apiVersion}, Kind=${d.obj.kind}): ${typeErr}`);
    const desired = k.prepared(owned(d.obj, rel), t, namespace);
    const invalid = k.validate(desired);
    if (invalid) throw new HelmError(`server-side apply failed for object ${where}: ${t.kind} "${name}" is invalid: ${invalid}`); // not captured
    let live = null;
    try {
      live = await t.read(state.cluster, namespace, name);
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
    // server-side apply: `kubectl scale` made kubectl the owner of .spec.replicas; a chart that
    // sets another number conflicts with it (helm v4.3.3, 25 Dec 2026). The same number does not.
    const key = `${namespace}/${name}`;
    if (live && t.kind === "Deployment" && state.scaled?.has(key) && desired.spec?.replicas !== undefined && desired.spec.replicas !== live.spec?.replicas) {
      const msg = `conflict occurred while applying object ${namespace}/${name} ${d.obj.apiVersion}, Kind=${d.obj.kind}: Apply failed with 1 conflict: conflict with "kubectl" with subresource "scale" using ${d.obj.apiVersion}: .spec.replicas`;
      throw new HelmError(msg, { conflict: true });
    }
  }
  // all checked: apply them in order
  for (const d of docs) {
    const t = findTypeByKind(d.obj.kind, d.obj.apiVersion);
    const namespace = t.namespaced ? d.obj.metadata?.namespace ?? rel.namespace : undefined;
    const desired = k.prepared(owned(d.obj, rel), t, namespace);
    await k.applyObject(state, t, namespace, desired);
    // Helm applies server-side: no last-applied-configuration annotation, which the
    // simulated cluster's apply writes
    await k.updateWithRetry(state, t, namespace, desired.metadata.name, (o) => {
      if (!o.metadata?.annotations?.[LAST_APPLIED]) return false;
      delete o.metadata.annotations[LAST_APPLIED];
    });
  }
  // what the old revision had and the new one does not is deleted
  const keep = new Set(docs.map((d) => objKey(d.obj, rel.namespace)));
  for (const o of (oldDocs ?? []).slice().reverse()) {
    if (keep.has(objKey(o, rel.namespace))) continue;
    await deleteObject(state, k, o, rel.namespace);
  }
  await k.letControllersReact();
}

async function deleteObject(state, k, o, namespace) {
  const t = findTypeByKind(o.kind, o.apiVersion);
  if (!t) return;
  await k.run(["delete", t.resource, o.metadata.name, ...(t.namespaced ? ["-n", o.metadata?.namespace ?? namespace] : []), "--wait=false", "--ignore-not-found"]);
}

function parseManifest(manifest) {
  return manifest
    .split(/(?:^|\n)---\n/)
    .map((p) => p.replace(/^# Source: .*\n/, "").trim())
    .filter(Boolean)
    .map((c) => yaml.parse(yaml11(c)));
}

function parseTimeout(s) {
  if (s === undefined) return 300_000;
  let ms = 0;
  for (const [, n, u] of String(s).matchAll(/([0-9.]+)(ms|h|m|s)/g)) ms += Number(n) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[u];
  return ms || Number(s) * 1000;
}

// --wait: until every Deployment of the release is available, or the timeout
async function waitReady(state, k, rel, docs, timeoutMs) {
  const deps = docs.filter((d) => d.obj.kind === "Deployment");
  const t = findType("deployments");
  let waited = 0;
  for (;;) {
    let pending = null;
    for (const d of deps) {
      const live = await t.read(state.cluster, rel.namespace, d.obj.metadata.name).catch(() => null);
      const want = live?.spec?.replicas ?? 1;
      const avail = live?.status?.availableReplicas ?? 0;
      if (!live || avail < want || (live.status?.updatedReplicas ?? 0) < want) {
        pending = `resource Deployment/${rel.namespace}/${d.obj.metadata.name} not ready. status: InProgress, message: Available: ${avail}/${want}`;
        break;
      }
    }
    if (!pending) return;
    if (waited >= timeoutMs) throw new HelmError(`${pending}\ncontext deadline exceeded`);
    const step = Math.min(1000, timeoutMs - waited);
    await state.tick(step);
    waited += step;
  }
}

// ---------- printing ----------

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n) => String(n).padStart(2, "0");
// Go's time.ANSIC: "Fri Dec 25 03:16:03 2026", the day padded with a space
function ansic(ms) {
  const d = new Date(ms);
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, " ")} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
}
// Go's Time.String(): "2026-12-25 03:16:03.578859985 +0000 UTC", trailing zeros of the fraction dropped
function goTime(ms) {
  const d = new Date(ms);
  // the cluster's clock counts milliseconds; Go's counts nanoseconds, so the last six digits are
  // made up, the same for the same moment
  const frac = (String(ms % 1000).padStart(3, "0") + String((ms * 7919 + 104729) % 1e6).padStart(6, "0")).replace(/0+$/, "");
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}${frac ? "." + frac : ""} +0000 UTC`;
}

// Helm's tables: every cell padded to its column's width, a tab between, the last column too
function table(rows) {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((c, i) => c.padEnd(w[i])).join("\t")).join("\n") + "\n";
}

function info(rel) {
  return `NAME: ${rel.name}\nLAST DEPLOYED: ${ansic(rel.modified)}\nNAMESPACE: ${rel.namespace}\nSTATUS: ${rel.status}\nREVISION: ${rel.version}\nDESCRIPTION: ${rel.description}\n`;
}

const chartLabel = (rel) => `${rel.chart.name}-${rel.chart.version}`;

function valuesYaml(v) {
  const p = plain(v);
  if (!p || Object.keys(p).length === 0) return "null\n";
  return yaml.stringify(p);
}

// ---------- commands ----------

async function cmdTemplate(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  if (positional.length === 0) throw new HelmError(`"helm template" requires at least 1 argument\n\nUsage:  helm template [NAME] [CHART] [flags]`); // not captured
  const [name, chartPath] = positional.length === 1 ? ["release-name", positional[0]] : positional;
  const chart = await loadChart(state, chartPath);
  const values = merge(chart.values, await userValues(state, flags));
  const namespace = flags.namespace ?? state.defaultNamespace;
  let r;
  try {
    r = renderChart(chart, name, namespace, values, 1);
  } catch (e) {
    if (e instanceof HelmError && e.parse) throw new HelmError(`${e.message}\n\nUse --debug flag to render out invalid YAML`);
    throw e;
  }
  io.out(r.manifest.trimEnd() + "\n");
  return 0;
}

async function install(state, k, io, name, chartPath, flags, { upgradeInstall = false } = {}) {
  const namespace = flags.namespace ?? state.defaultNamespace;
  if ((await history(state, namespace, name)).length) {
    throw new HelmError("INSTALLATION FAILED: release name check failed: cannot reuse a name that is still in use", { pre: 'level=ERROR msg="release name check failed" error="cannot reuse a name that is still in use"\n' });
  }
  let chart, config, values, r;
  try {
    chart = await loadChart(state, chartPath);
    config = await userValues(state, flags);
    values = merge(chart.values, config);
    r = renderChart(chart, name, namespace, values, 1);
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    throw new HelmError(`INSTALLATION FAILED: ${e.message}`);
  }
  const rel = {
    name,
    namespace,
    version: 1,
    status: "deployed",
    description: "Install complete",
    modified: state.cluster.clock.nowMs(),
    chart: { name: chart.meta.name, version: String(chart.meta.version), appVersion: chart.meta.appVersion === undefined ? "" : String(chart.meta.appVersion) },
    config: plain(config),
    values: plain(values),
    manifest: r.manifest,
  };
  const taken = await ownershipError(state, rel, r.docs);
  if (taken) throw new HelmError(`INSTALLATION FAILED: ${taken}`);
  try {
    await applyDocs(state, k, rel, r.docs, []);
    if (flags.wait) await waitReady(state, k, rel, r.docs, parseTimeout(flags.timeout));
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    rel.status = "failed";
    rel.description = `Release "${name}" failed: ${e.message}`;
    rel.modified = state.cluster.clock.nowMs();
    await saveRelease(state, rel);
    throw new HelmError(`INSTALLATION FAILED: ${e.message}`);
  }
  await saveRelease(state, rel);
  if (upgradeInstall) io.out(`Release "${name}" does not exist. Installing it now.\n`);
  io.out(info(rel) + "TEST SUITE: None\n");
  return 0;
}

async function cmdInstall(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  if (positional.length < 2) throw new HelmError(`INSTALLATION FAILED: must either provide a name or specify --generate-name`); // not captured
  return install(state, k, io, positional[0], positional[1], flags);
}

async function newRevision(state, k, io, last, deployed, chart, config, values, r, description, flags) {
  const rel = {
    name: last.name,
    namespace: last.namespace,
    version: last.version + 1,
    status: "deployed",
    description,
    modified: state.cluster.clock.nowMs(),
    chart: chart,
    config: plain(config),
    values: plain(values),
    manifest: r.manifest,
  };
  try {
    await applyDocs(state, k, rel, r.docs, deployed ? parseManifest(deployed.manifest) : []);
    if (flags.wait) await waitReady(state, k, rel, r.docs, parseTimeout(flags.timeout));
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    rel.status = "failed";
    rel.description = `${description.startsWith("Rollback") ? "Rollback" : "Upgrade"} "${rel.name}" failed: ${e.message}`;
    rel.modified = state.cluster.clock.nowMs();
    await saveRelease(state, rel);
    throw e;
  }
  if (deployed) {
    // the time shown stays the revision's own (helm history, 25 Dec 2026)
    deployed.status = "superseded";
    await saveRelease(state, deployed);
  }
  await saveRelease(state, rel);
  return rel;
}

async function cmdUpgrade(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  if (positional.length < 2) throw new HelmError(`"helm upgrade" requires 2 arguments\n\nUsage:  helm upgrade [RELEASE] [CHART] [flags]`); // not captured
  const [name, chartPath] = positional;
  const namespace = flags.namespace ?? state.defaultNamespace;
  const h = await history(state, namespace, name);
  if (h.length === 0) {
    if (flags.install) return install(state, k, io, name, chartPath, flags, { upgradeInstall: true });
    throw new HelmError(`UPGRADE FAILED: "${name}" has no deployed releases`);
  }
  const last = h.at(-1);
  const deployed = [...h].reverse().find((r) => r.status === "deployed");
  let chart, config, values, r;
  try {
    chart = await loadChart(state, chartPath);
    config = await userValues(state, flags);
    if (flags["reuse-values"]) config = overlay(last.config ?? {}, config);
    values = merge(chart.values, config);
    r = renderChart(chart, name, namespace, values, last.version + 1);
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    throw new HelmError(`UPGRADE FAILED: ${e.message}`); // the path error with this prefix is a guess from install's
  }
  const meta = { name: chart.meta.name, version: String(chart.meta.version), appVersion: chart.meta.appVersion === undefined ? "" : String(chart.meta.appVersion) };
  let rel;
  try {
    rel = await newRevision(state, k, io, last, deployed, meta, config, values, r, "Upgrade complete", flags);
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    const pre = e.conflict ? `level=WARN msg="upgrade failed" name=${name} error=${JSON.stringify(e.message)}\n` : "";
    throw new HelmError(`UPGRADE FAILED: ${e.message}`, { pre });
  }
  io.out(`Release "${name}" has been upgraded. Happy Helming!\n` + info(rel) + "TEST SUITE: None\n");
  return 0;
}

async function cmdRollback(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  const [name, rev] = positional;
  const namespace = flags.namespace ?? state.defaultNamespace;
  const h = await history(state, namespace, name);
  if (h.length === 0) throw new HelmError("release: not found");
  const last = h.at(-1);
  const deployed = [...h].reverse().find((r) => r.status === "deployed");
  let target;
  if (rev === undefined || rev === "0") target = h.length > 1 ? h.at(-2) : null;
  else target = h.find((r) => String(r.version) === String(rev));
  if (!target) throw new HelmError(`release has no ${rev ?? 0} version`);
  const docs = parseManifest(target.manifest).map((obj) => ({ obj }));
  const r = { docs, manifest: target.manifest };
  try {
    await newRevision(state, k, io, last, deployed, target.chart, target.config, target.values, r, `Rollback to ${target.version}`, flags);
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    throw new HelmError(`an error occurred while rolling back the release. original rollback error: ${e.message}`); // not captured
  }
  io.out("Rollback was a success! Happy Helming!\n");
  return 0;
}

async function cmdUninstall(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  const namespace = flags.namespace ?? state.defaultNamespace;
  for (const name of positional) {
    const h = await history(state, namespace, name);
    if (h.length === 0) throw new HelmError(`uninstall: Release not loaded: ${name}: release: not found`);
    const last = h.at(-1);
    for (const o of parseManifest(last.manifest).reverse()) await deleteObject(state, k, o, namespace);
    const t = findType("secrets");
    for (const r of h) await t.del(state.cluster, namespace, secretName(name, r.version)).catch(() => {});
    io.out(`release "${name}" uninstalled\n`);
  }
  await k.letControllersReact();
  return 0;
}

async function cmdList(state, k, args, io) {
  // Helm 4 has no --all / -a here any more: a failed release is listed anyway (v4.3.3, 25 Dec 2026)
  if (args.includes("--all")) throw new HelmError("unknown flag: --all");
  if (args.includes("-a")) throw new HelmError("unknown shorthand flag: 'a' in -a");
  const { flags } = parseArgs(args);
  let rels;
  if (flags["all-namespaces"]) {
    const nsList = (await state.cluster.api.corev1.listNamespace({})).items.map((n) => n.metadata.name);
    rels = [];
    for (const n of nsList) rels.push(...(await releases(state, n)));
    rels.sort((a, b) => a.version - b.version);
  } else rels = await releases(state, flags.namespace ?? state.defaultNamespace);
  const latest = new Map();
  for (const r of rels) {
    const key = `${r.namespace}/${r.name}`;
    if (!latest.has(key) || latest.get(key).version < r.version) latest.set(key, r);
  }
  const rows = [["NAME", "NAMESPACE", "REVISION", "UPDATED", "STATUS", "CHART", "APP VERSION"]];
  // --failed, --deployed, --superseded: only those
  const only = ["failed", "deployed", "superseded"].filter((x) => flags[x]);
  for (const r of [...latest.values()].filter((r) => only.length === 0 || only.includes(r.status)).sort((a, b) => a.name.localeCompare(b.name))) {
    rows.push([r.name, r.namespace, String(r.version), goTime(r.modified), r.status, chartLabel(r), r.chart.appVersion]);
  }
  io.out(table(rows));
  return 0;
}

async function cmdHistory(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  const h = await history(state, flags.namespace ?? state.defaultNamespace, positional[0]);
  if (h.length === 0) throw new HelmError("release: not found");
  const rows = [["REVISION", "UPDATED", "STATUS", "CHART", "APP VERSION", "DESCRIPTION"]];
  for (const r of flags.max ? h.slice(-Number(flags.max)) : h) {
    // a description over two lines is cut where the column would end, as uitable does (wt, 25 Dec)
    let d = r.description;
    if (d.includes("\n")) d = d.slice(0, d.indexOf("\n") - 3) + "...";
    rows.push([String(r.version), ansic(r.modified), r.status, chartLabel(r), r.chart.appVersion, d]);
  }
  io.out(table(rows));
  return 0;
}

async function cmdStatus(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  const namespace = flags.namespace ?? state.defaultNamespace;
  const h = await history(state, namespace, positional[0]);
  if (h.length === 0) throw new HelmError("release: not found");
  const rel = h.at(-1);
  let out = info(rel);
  // the release's objects that still exist, as kubectl prints them. Helm 4 prints the groups in
  // the order of a Go map, which differs between runs; here it is always Deployment, its pods,
  // then the rest.
  const sections = [];
  const objs = parseManifest(rel.manifest);
  const deps = objs.filter((o) => o.kind === "Deployment");
  for (const o of deps) {
    const r = await k.run(["get", "deployment", o.metadata.name, "-n", namespace]);
    if (r.code !== 0) continue; // a Deployment deleted by hand: no pods are related to it any more
    sections.push(`==> v1/Deployment\n${r.stdout}`);
    const pods = await k.run(["get", "pods", "-n", namespace, "-l", Object.entries(o.spec?.selector?.matchLabels ?? {}).map(([a, b]) => `${a}=${b}`).join(",")]);
    if (pods.code === 0 && pods.stdout.trim()) sections.push(`==> v1/Pod(related)\n${pods.stdout}`);
  }
  for (const o of objs.filter((x) => x.kind !== "Deployment")) {
    const t = findTypeByKind(o.kind, o.apiVersion);
    if (!t) continue;
    const r = await k.run(["get", t.resource, o.metadata.name, ...(t.namespaced ? ["-n", namespace] : [])]);
    if (r.code === 0) sections.push(`==> ${o.apiVersion}/${o.kind}\n${r.stdout}`);
  }
  if (sections.length) out += "RESOURCES:\n" + sections.map((s) => s + "\n").join("") + "\n";
  io.out(out + "TEST SUITE: None\n");
  return 0;
}

async function cmdGet(state, k, args, io) {
  const [what, ...rest] = args;
  const { flags, positional } = parseArgs(rest);
  const h = await history(state, flags.namespace ?? state.defaultNamespace, positional[0]);
  if (h.length === 0) throw new HelmError("release: not found");
  const rel = h.at(-1);
  if (what === "values") {
    if (flags.all) io.out("COMPUTED VALUES:\n" + valuesYaml(rel.values));
    else io.out("USER-SUPPLIED VALUES:\n" + valuesYaml(rel.config));
    return 0;
  }
  if (what === "manifest") {
    io.out(rel.manifest + "\n");
    return 0;
  }
  throw new HelmError(`unknown command "${what}" for "helm get"`); // not captured
}

async function cmdShow(state, k, args, io) {
  const [what, ...rest] = args;
  const { positional } = parseArgs(rest);
  const chart = await loadChart(state, positional[0]);
  if (what === "values") io.out(chart.valuesText + "\n");
  else if (what === "chart") io.out(yaml.stringify(chart.meta) + "\n");
  else throw new HelmError(`unknown command "${what}" for "helm show"`); // not captured
  return 0;
}

async function cmdLint(state, k, args, io) {
  const { flags, positional } = parseArgs(args);
  const path = positional[0] ?? ".";
  const chart = await loadChart(state, path);
  let msg = `==> Linting ${path}\n`;
  if (!chart.meta.icon) msg += "[INFO] Chart.yaml: icon is recommended\n";
  let failed = false;
  try {
    renderChart(chart, "release-name", state.defaultNamespace, merge(chart.values, await userValues(state, flags)), 1);
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    msg += `[ERROR] templates/: ${e.message}\n`;
    failed = true;
  }
  if (failed) {
    io.err("Error: 1 chart(s) linted, 1 chart(s) failed\n");
    io.out(msg + "\n");
    return 1;
  }
  io.out(msg + "\n1 chart(s) linted, 0 chart(s) failed\n");
  return 0;
}

const COMMANDS = {
  template: cmdTemplate,
  install: cmdInstall,
  upgrade: cmdUpgrade,
  rollback: cmdRollback,
  uninstall: cmdUninstall,
  list: cmdList,
  ls: cmdList,
  history: cmdHistory,
  status: cmdStatus,
  get: cmdGet,
  show: cmdShow,
  lint: cmdLint,
};

// k: { run, prepared, validate, applyObject, letControllersReact } from kubectl.js
export async function runHelm(state, args, io, k) {
  const [cmd, ...rest] = args;
  try {
    if (cmd === "version") {
      io.out(HELM_VERSION + "\n");
      return 0;
    }
    const handler = COMMANDS[cmd];
    if (!handler) throw new HelmError(cmd ? `unknown command "${cmd}" for "helm"\nRun 'helm --help' for usage.` : "no command given");
    return await handler(state, k, rest, io);
  } catch (e) {
    if (!(e instanceof HelmError)) throw e;
    io.err(`${e.pre}Error: ${e.message}\n`);
    return 1;
  }
}
