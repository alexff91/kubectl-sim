// The kubectl command line, on top of a Webernetes cluster.
//
// Each command follows the behaviour and messages of kubectl v1.34
// (staging/src/k8s.io/kubectl/pkg/cmd/...); see README "Where the formats
// come from" for the file each one is based on.

import { tokenize, parseFlags, UsageError } from "./argv.js";
import { kubectlTable } from "./tabwriter.js";
import { rfc3339, since } from "./duration.js";
import * as yaml from "./yaml.js";
import { parseSelector, matchesSelector, formatLabels } from "./selectors.js";
import {
  TYPES,
  UNSUPPORTED,
  findType,
  findTypeByKind,
  kindString,
  qualifiedResource,
  listItems,
  readItem,
  isNotFound,
  isConflict,
  encodeBase64,
} from "./resources.js";
import { headers, rowFor, aggregateEvents, firstSeenOrder } from "./printers.js";
import { describePod, describeDeployment, describeReplicaSet, describeService, describeEndpointSlice, describeNode, describeIngress, formatEndpoints, canonicalQuantity, SIM_PREFIX } from "./describe.js";
import { installCompat, advance, containerLog, settle } from "./sim.js";
import { createMemoryFs } from "./vfs.js";
import { validate, unknownFields, decodeError, resourceWarnings } from "./validate.js";
import { quantityError } from "./quantity.js";
import { applyDefaults } from "./defaults.js";
import { runHelm } from "./helm.js";

export const VERSION = "0.1.10";
const LAST_APPLIED = "kubectl.kubernetes.io/last-applied-configuration";
const REVISION = "deployment.kubernetes.io/revision";
const CHANGE_CAUSE = "kubernetes.io/change-cause";

// An error printed as "error: <message>".
class CmdError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.exitCode = code;
  }
}

// An error from the API server: "Error from server (<Reason>): <message>".
class ServerError extends Error {
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

function notFound(t, name) {
  return new ServerError("NotFound", `${qualifiedResource(t)} "${name}" not found`);
}

const NS_FLAGS = { namespace: { short: "n", type: "string" } };

export function createKubectl(cluster, options = {}) {
  installCompat(cluster);
  const fs = options.fs ?? createMemoryFs();
  const state = {
    cluster,
    fs,
    defaultNamespace: options.namespace ?? "default",
    // How commands that wait (rollout status, delete) let time pass.
    tick: options.tick ?? ((ms) => advance(cluster, ms)),
    maxWaitMs: options.maxWaitMs ?? 15 * 60 * 1000,
  };

  async function run(line) {
    // `parts` keeps the order the lines were written in: a warning on stderr comes before the
    // "created" on stdout, as in a terminal.
    const out = { stdout: "", stderr: "", code: 0 };
    // not enumerable: a result still deep-equals { stdout, stderr, code }
    Object.defineProperty(out, "parts", { value: [], enumerable: false });
    const part = (fd, s) => {
      if (!s) return;
      const last = out.parts.at(-1);
      if (last && last.fd === fd) last.text += s;
      else out.parts.push({ fd, text: s });
    };
    const io = {
      out: (s) => ((out.stdout += s), part(1, s)),
      err: (s) => ((out.stderr += s), part(2, s)),
    };
    try {
      let args = Array.isArray(line) ? [...line] : tokenize(String(line));
      if (args[0] === "helm") {
        // helm on the same cluster and files (src/helm.js); it reads and changes objects the way
        // kubectl's own commands do
        const code = await runHelm(state, args.slice(1), io, { run, prepared, validate, applyObject, updateWithRetry, letControllersReact });
        out.code = code;
        return out;
      }
      if (args[0] === "kubectl" || args[0] === "k") args = args.slice(1);
      if (args.length === 0) {
        io.out(HELP);
        return out;
      }
      // a namespace written before the command (`kubectl -n kube-system get pods`) is the same
      // flag after it
      while ((args[0] === "-n" || args[0] === "--namespace") && args.length > 2) args = [args[2], args[0], args[1], ...args.slice(3)];
      if (/^(-n|--namespace)=/.test(args[0] ?? "") && args.length > 1) args = [args[1], args[0], ...args.slice(2)];
      const [cmd, ...rest] = args;
      const handler = COMMANDS[cmd];
      if (!handler) {
        // no "Did you mean this?" when nothing is close: kubectl prints the block only with a name in it
        const near = suggest(cmd);
        throw new CmdError(`unknown command "${cmd}" for "kubectl"` + (near ? `\n\nDid you mean this?\n${near}` : ""));
      }
      const code = await handler(state, rest, io);
      if (typeof code === "number") out.code = code;
    } catch (e) {
      out.code = e.exitCode ?? 1;
      if (e instanceof ServerError) io.err(`Error from server (${e.reason}): ${e.message}\n`);
      else if (e instanceof CmdError || e instanceof UsageError) io.err(`error: ${e.message}\n`);
      else if (e instanceof InvalidError) io.err(`${e.message}\n`);
      else {
        const api = apiStatus(e);
        if (api) io.err(`Error from server (${api.reason}): ${api.message}\n`);
        else io.err(`error: ${e?.message ?? String(e)}\n`);
      }
    }
    return out;
  }

  return { run, fs, cluster, version: VERSION };
}

// Webernetes client errors carry the API Status as JSON in the message.
function apiStatus(e) {
  const text = String(e?.message ?? "");
  const m = /Body: "?(\{[\s\S]*\})"?\s*$/.exec(text);
  let body = e?.body;
  if (!body && m) {
    try {
      body = JSON.parse(m[1]);
    } catch {
      body = undefined;
    }
  }
  if (body && typeof body === "object" && body.kind === "Status") {
    return { reason: body.reason || "InternalError", message: body.message ?? "" };
  }
  return undefined;
}

function suggest(cmd) {
  const names = Object.keys(COMMANDS);
  const best = names
    .map((n) => [n, distance(n, cmd)])
    .sort((a, b) => a[1] - b[1])[0];
  return best && best[1] <= 2 ? `\t${best[0]}\n` : "";
}

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

const now = (state) => state.cluster.clock.nowMs();

function ns(state, flags) {
  return flags.namespace || state.defaultNamespace;
}

function typeOrThrow(name) {
  const t = findType(name);
  if (t) return t;
  const plural = UNSUPPORTED[String(name).toLowerCase()];
  if (plural) throw new CmdError(`the server doesn't have a resource type "${name}"`);
  throw new CmdError(`the server doesn't have a resource type "${name}"`);
}

// "pods", "pod/x", "pods,svc", "deploy x y" -> [{ type, names: [] | null }]
function resourceArgs(args, { allowAll = false } = {}) {
  if (args.length === 0) return [];
  const out = [];
  if (args.every((a) => a.includes("/"))) {
    for (const a of args) {
      const [tn, name] = a.split("/");
      if (!name) throw new CmdError(`arguments in resource/name form must have a single resource and name`);
      const t = typeOrThrow(tn);
      const prev = out.find((r) => r.type === t);
      if (prev) prev.names.push(name);
      else out.push({ type: t, names: [name] });
    }
    return out;
  }
  if (args.some((a) => a.includes("/"))) {
    throw new CmdError("there is no need to specify a resource type as a separate argument when passing arguments in resource/name form (e.g. 'kubectl get resource/<resource_name>' instead of 'kubectl get resource resource/<resource_name>'");
  }
  const [typesArg, ...names] = args;
  for (const tn of typesArg.split(",")) {
    if (tn === "all" && allowAll) {
      for (const r of ["pods", "services", "deployments", "replicasets"]) out.push({ type: findType(r), names: null, fromAll: true });
      continue;
    }
    out.push({ type: typeOrThrow(tn), names: names.length ? [...names] : null });
  }
  if (names.length && out.length > 1) throw new CmdError("you must specify only one resource");
  return out;
}

// Object as `-o yaml/json` print it: RFC 3339 times, no managedFields,
// apiVersion/kind/metadata/spec/status first (Go struct order).
function toOutput(obj) {
  const plain = JSON.parse(
    JSON.stringify(obj, (k, v) => {
      if (v instanceof Date) return rfc3339(v);
      return v;
    }),
  );
  if (plain.metadata) delete plain.metadata.managedFields;
  if (plain.metadata?.annotations) {
    for (const k of Object.keys(plain.metadata.annotations)) if (k.startsWith(SIM_PREFIX)) delete plain.metadata.annotations[k];
    if (Object.keys(plain.metadata.annotations).length === 0) delete plain.metadata.annotations;
  }
  // metav1.Time has second precision on the wire.
  const fixTimes = (v) => {
    if (Array.isArray(v)) v.forEach(fixTimes);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (typeof x === "string" && /(Time|Timestamp|At)$/.test(k) && /^\d{4}-\d\d-\d\dT[\d:]+\.\d+Z$/.test(x)) v[k] = rfc3339(x);
        else fixTimes(x);
      }
    }
  };
  fixTimes(plain);
  // every Service read from an API server carries an (empty) load-balancer status
  if (plain.kind === "Service" && plain.status === undefined) plain.status = { loadBalancer: {} };
  const order = ["apiVersion", "kind", "metadata", "spec", "status"];
  const metaOrder = ["name", "generateName", "namespace", "uid", "resourceVersion", "generation", "creationTimestamp", "deletionTimestamp", "deletionGracePeriodSeconds", "labels", "annotations", "ownerReferences", "finalizers"];
  const sorted = {};
  for (const k of order) if (k in plain) sorted[k] = plain[k];
  for (const k of Object.keys(plain)) if (!(k in sorted)) sorted[k] = plain[k];
  if (sorted.metadata) {
    const m = {};
    for (const k of metaOrder) if (k in sorted.metadata) m[k] = sorted.metadata[k];
    for (const k of Object.keys(sorted.metadata)) if (!(k in m)) m[k] = sorted.metadata[k];
    sorted.metadata = m;
  }
  return sorted;
}

function printObjects(objs, format, single) {
  if (format === "yaml") {
    if (single) return yaml.stringify(toOutput(objs[0]));
    return yaml.stringify({ apiVersion: "v1", items: objs.map(toOutput), kind: "List", metadata: { resourceVersion: "" } });
  }
  if (format === "json") {
    // kubectl prints JSON with every map's keys in alphabetical order
    const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
    if (single) return JSON.stringify(sorted(toOutput(objs[0])), null, 4) + "\n";
    return JSON.stringify(sorted({ apiVersion: "v1", items: objs.map(toOutput), kind: "List", metadata: { resourceVersion: "" } }), null, 4) + "\n";
  }
  throw new CmdError(`unable to match a printer suitable for the output format "${format}", allowed formats are: json,name,wide,yaml`);
}

// ---------------------------------------------------------------------------
// get
// ---------------------------------------------------------------------------

// -o jsonpath=TEMPLATE, the part people use: text, {.a.b}, {.a[0].b}, {.items[*].metadata.name}
// and {"\n"}. A string prints as it is, a map or list as JSON, a missing field as nothing; there
// is no newline at the end unless the template has one (k3s v1.34.1, 18 Dec 2026). Filters,
// ranges and unions are not here.
function jsonpathCheck(template) {
  let depth = 0;
  for (const ch of template) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    if (depth < 0 || depth > 1) break;
  }
  if (depth !== 0) throw new CmdError(`error parsing jsonpath ${template}, unclosed action`);
  for (const m of template.matchAll(/\{([^}]*)\}/g)) {
    const expr = m[1].trim();
    if (/^"(?:[^"\\]|\\.)*"$/.test(expr) || /^'(?:[^'\\]|\\.)*'$/.test(expr)) continue;
    if (!/^\$?(\.(?:[A-Za-z0-9_\-/]|\\\.)+|\.?\[(\d+|\*)\]|\.?\[\?\(@\.[A-Za-z0-9_.\-/]+\s*==\s*(?:"[^"]*"|'[^']*'|[A-Za-z0-9_.\-]+)\)\]|\.\*|\.)*$/.test(expr)) throw new CmdError(`kubectl-sim's jsonpath reads fields, [N], [*] and [?(@.field=="value")] only: {${expr}}`);
  }
}

function jsonpathRender(template, root) {
  // a map prints as JSON with its keys in alphabetical order, as Go writes a map
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const show = (v) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(sorted(v)) : String(v));
  const FILTER = /^\.?\[\?\(@\.([A-Za-z0-9_.\-/]+)\s*==\s*(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_.\-]+))\)\]$/;
  return template.replace(/\{([^}]*)\}/g, (_all, raw) => {
    const expr = raw.trim();
    if (/^["']/.test(expr)) return expr.slice(1, -1).replace(/\\n/g, "\n").replace(/\\t/g, "\t");
    let values = [root];
    for (const step of expr.replace(/^\$/, "").match(/\.?\[\?\([^)]*\)\]|\.(?:[A-Za-z0-9_\-/]|\\\.)+|\[(?:\d+|\*)\]|\.\*/g) ?? []) {
      const next = [];
      const f = FILTER.exec(step);
      for (const v of values) {
        if (v === undefined || v === null) continue;
        if (f) {
          // [?(@.type=="Ready")]: the items of a list whose field has that value
          const want = f[2] ?? f[3] ?? f[4];
          for (const item of Array.isArray(v) ? v : []) {
            let got = item;
            for (const k of f[1].split(".")) got = got === undefined || got === null ? undefined : got[k];
            if (got !== undefined && String(got) === want) next.push(item);
          }
          continue;
        }
        if (step === "[*]" || step === ".*") next.push(...(Array.isArray(v) ? v : typeof v === "object" ? Object.values(v) : []));
        else if (step.startsWith("[")) next.push(Array.isArray(v) ? v[Number(step.slice(1, -1))] : undefined);
        else next.push(typeof v === "object" ? v[step.slice(1).replace(/\\\./g, ".")] : undefined);
      }
      values = next;
    }
    return values.map(show).join(" ");
  });
}

// --field-selector for the fields people use: events by the object they are about
// (involvedObject.name=web), by type or reason; pods by status.phase or spec.nodeName; anything
// by metadata.name. `=`, `==` and `!=`, joined with commas. A real API server knows a fixed list
// of fields per resource and refuses the rest with the words below (k3s v1.34.1, 19 Dec 2026).
const FIELD_SELECTORS = {
  Event: ["involvedObject.kind", "involvedObject.namespace", "involvedObject.name", "involvedObject.uid", "involvedObject.apiVersion", "involvedObject.fieldPath", "reason", "type", "source", "reportingComponent"],
  Pod: ["spec.nodeName", "spec.restartPolicy", "spec.schedulerName", "spec.serviceAccountName", "status.phase", "status.podIP"],
};
function fieldSelect(list, type, text) {
  const gv = String(type.apiVersion ?? "v1");
  const refuse = (why) => new ServerError("BadRequest", `Unable to find "${gv.includes("/") ? gv : "/" + gv}, Resource=${type.resource}" that match label selector "", field selector "${text}": ${why}`);
  const terms = [];
  for (const part of String(text).split(",").filter(Boolean)) {
    const m = /^([^=!]+)(==|=|!=)(.*)$/.exec(part);
    if (!m) throw refuse(`invalid selector: '${part}'; can't understand '${part}'`);
    const known = ["metadata.name", "metadata.namespace", ...(FIELD_SELECTORS[type.kind] ?? [])];
    if (!known.includes(m[1])) throw refuse(`field label not supported: ${m[1]}`);
    terms.push({ path: m[1].split("."), not: m[2] === "!=", value: m[3] });
  }
  const out = list.filter((o) =>
    terms.every((t) => {
      let v = o;
      for (const k of t.path) v = v === undefined || v === null ? undefined : v[k];
      if (t.path.join(".") === "source") v = o.source?.component;
      return (String(v ?? "") === t.value) !== t.not;
    }),
  );
  // events come back by name, and an event's name is its object's name plus the time it was
  // first written: grouped by object, oldest first
  if (type.kind === "Event") {
    const seen = firstSeenOrder(out);
    return seen.sort((a, b) => String(a.involvedObject?.name ?? "").localeCompare(String(b.involvedObject?.name ?? "")));
  }
  return out;
}

// -o custom-columns=HEADER:.path.to.field,HEADER2:.other — one column per pair, `<none>` where an
// object has no such field (kubectl v1.34.1, 20 Dec 2026).
function customColumns(spec) {
  if (spec === "") throw new CmdError("custom-columns format specified but no custom columns given");
  return spec.split(",").map((part) => {
    const colon = part.indexOf(":");
    if (colon < 0) throw new CmdError(`unexpected custom-columns spec: ${part}, expected <header>:<json-path-expr>`);
    return { header: part.slice(0, colon), path: part.slice(colon + 1) };
  });
}

function columnValue(obj, path) {
  let cur = obj;
  const expr = path.replace(/^\{|\}$/g, "").replace(/^\./, "");
  // a dot that belongs to a key is written \. (…annotations.deployment\.kubernetes\.io/revision)
  for (const step of expr.split(/(?<!\\)\./).filter(Boolean)) {
    const m = /^([^[\]]*)((?:\[\d+\])*)$/.exec(step);
    if (!m) return "<none>";
    if (m[1]) cur = cur?.[m[1].replace(/\\\./g, ".")];
    for (const idx of m[2].matchAll(/\[(\d+)\]/g)) cur = cur?.[Number(idx[1])];
    if (cur === undefined || cur === null) return "<none>";
  }
  if (cur === undefined || cur === null) return "<none>";
  return typeof cur === "object" ? JSON.stringify(cur) : String(cur);
}

async function cmdGet(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    {
      ...NS_FLAGS,
      "all-namespaces": { short: "A", type: "bool" },
      output: { short: "o", type: "string" },
      selector: { short: "l", type: "string" },
      "show-labels": { type: "bool" },
      "no-headers": { type: "bool" },
      watch: { short: "w", type: "bool" },
      "sort-by": { type: "string" },
      "ignore-not-found": { type: "bool" },
      "field-selector": { type: "string" },
    },
    "kubectl get",
  );
  if (flags.watch) throw new CmdError("--watch is not supported by kubectl-sim; run the command again to see changes");
  const reqs = resourceArgs(positional, { allowAll: true });
  if (reqs.length === 0) {
    throw new CmdError(
      'Required resource not specified.\nUse "kubectl explain <resource>" for a detailed description of that resource (e.g. kubectl explain pods).\nSee \'kubectl get -h\' for help and examples',
    );
  }
  const format = flags.output ?? "";
  if (format === "jsonpath") throw new CmdError("template format specified but no template given");
  const template = format.startsWith("jsonpath=") ? format.slice("jsonpath=".length) : null;
  const columns = format.startsWith("custom-columns=") ? customColumns(format.slice("custom-columns=".length)) : null;
  if (template === null && columns === null && !["", "wide", "yaml", "json", "name"].includes(format)) {
    throw new CmdError(`unable to match a printer suitable for the output format "${format}", allowed formats are: json,name,wide,yaml`);
  }
  if (template !== null) jsonpathCheck(template);
  const namespace = ns(state, flags);
  const allNs = !!flags["all-namespaces"];
  const selector = flags.selector ? parseSelector(flags.selector) : null;
  const groups = [];
  const errors = [];
  for (const r of reqs) if (r.type.deprecated && !r.fromAll) io.err(r.type.deprecated + "\n");
  for (const r of reqs) {
    const items = [];
    if (r.names) {
      for (const name of r.names) {
        try {
          items.push(await readItem(state.cluster, r.type, r.type.namespaced ? namespace : undefined, name));
        } catch (e) {
          if (!isNotFound(e)) throw e;
          if (!flags["ignore-not-found"]) errors.push(notFound(r.type, name));
        }
      }
    } else {
      let list = await listItems(state.cluster, r.type, r.type.namespaced && !allNs ? namespace : undefined);
      if (selector) list = list.filter((o) => matchesSelector(selector, o.metadata?.labels));
      if (r.type.kind === "Event") list = aggregateEvents(list);
      if (flags["field-selector"]) {
        list = fieldSelect(list, r.type, flags["field-selector"]);
      }
      list = sortItems(list, flags["sort-by"]);
      items.push(...list);
    }
    if (items.length) groups.push({ type: r.type, items });
  }
  // a Deployment read as an object (-o yaml, json, jsonpath, custom-columns) carries its revision
  if (format !== "" && format !== "wide" && format !== "name") {
    for (const g of groups) {
      if (g.type.kind !== "Deployment") continue;
      g.items = await Promise.all(g.items.map(async (d) => revisionShown(d, await deploymentReplicaSets(state, d))));
    }
  }
  const all = groups.flatMap((g) => g.items);
  if (template !== null) {
    // one named object is the root; anything else is a List, as with -o json
    const single = reqs.length === 1 && reqs[0].names?.length === 1 && all.length === 1;
    for (const e of errors) io.err(`Error from server (NotFound): ${e.message}\n`);
    if (all.length || !single) io.out(jsonpathRender(template, single ? toOutput(all[0]) : { apiVersion: "v1", items: all.map(toOutput), kind: "List", metadata: { resourceVersion: "" } }));
    return errors.length ? 1 : 0;
  }
  if (columns !== null) {
    if (all.length) {
      const rows = flags["no-headers"] ? [] : [columns.map((c) => c.header)];
      for (const o of all) rows.push(columns.map((c) => columnValue(toOutput(o), c.path)));
      io.out(kubectlTable(rows));
    }
  } else if (format === "yaml" || format === "json") {
    const single = reqs.length === 1 && reqs[0].names?.length === 1 && all.length === 1;
    if (all.length || !single) io.out(printObjects(all, format, single));
  } else if (format === "name") {
    for (const g of groups) for (const o of g.items) io.out(`${kindString(g.type)}/${o.metadata.name}\n`);
  } else {
    const withKind = groups.length > 1;
    let first = true;
    for (const g of groups) {
      const wide = format === "wide";
      const withNs = allNs && g.type.namespaced;
      let head = headers(g.type.kind, wide);
      if (withNs) head = ["NAMESPACE", ...head];
      if (flags["show-labels"]) head = [...head, "LABELS"];
      const rows = flags["no-headers"] ? [] : [head];
      for (const o of g.items) {
        let row = rowFor(o, wide, now(state));
        if (withKind && g.type.kind !== "Event") row[0] = `${kindString(g.type)}/${row[0]}`;
        if (withNs) row = [o.metadata?.namespace ?? "", ...row];
        if (flags["show-labels"]) row.push(formatLabels(o.metadata?.labels));
        rows.push(row);
      }
      if (!first) io.out("\n");
      first = false;
      io.out(kubectlTable(rows));
    }
  }
  for (const e of errors) io.err(`Error from server (${e.reason}): ${e.message}\n`);
  if (all.length === 0 && errors.length === 0 && !flags["ignore-not-found"] && format !== "yaml" && format !== "json") {
    const anyNamed = reqs.some((r) => r.names);
    if (!anyNamed) {
      const nsScoped = reqs.every((r) => r.type.namespaced) && !allNs;
      io.err(nsScoped ? `No resources found in ${namespace} namespace.\n` : "No resources found\n");
    }
  }
  return errors.length ? 1 : 0;
}

function sortItems(items, sortBy) {
  if (!sortBy) return items;
  const path = sortBy.replace(/^\{?\.?/, "").replace(/\}$/, "").split(".");
  const get = (o) => path.reduce((v, k) => (v == null ? v : v[k]), o);
  return [...items].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    const xv = x instanceof Date ? x.getTime() : typeof x === "string" && !Number.isNaN(Date.parse(x)) && /\d{4}-/.test(x) ? Date.parse(x) : x;
    const yv = y instanceof Date ? y.getTime() : typeof y === "string" && !Number.isNaN(Date.parse(y)) && /\d{4}-/.test(y) ? Date.parse(y) : y;
    if (xv === yv) return 0;
    if (xv === undefined) return -1;
    if (yv === undefined) return 1;
    return xv < yv ? -1 : 1;
  });
}

// ---------------------------------------------------------------------------
// describe
// ---------------------------------------------------------------------------

async function eventsFor(state, obj) {
  const namespace = obj.metadata.namespace;
  const list = await listItems(state.cluster, findType("events"), namespace);
  return list.filter((e) => {
    const io = e.involvedObject ?? {};
    if (obj.metadata.uid && io.uid) return io.uid === obj.metadata.uid;
    return io.name === obj.metadata.name && io.kind === obj.kind;
  });
}

async function deploymentReplicaSets(state, d) {
  const sets = await listItems(state.cluster, findType("replicasets"), d.metadata.namespace);
  return sets.filter((rs) => (rs.metadata.ownerReferences ?? []).some((r) => r.uid === d.metadata.uid));
}

function rsMatchesTemplate(rs, d) {
  const strip = (t) => {
    const c = structuredClone(t ?? {});
    if (c.metadata?.labels) delete c.metadata.labels["pod-template-hash"];
    return canonicalJson(c);
  };
  return strip(rs.spec?.template) === strip(d.spec?.template);
}

function newAndOld(state, d, sets) {
  const rev = (o) => Number(o.metadata?.annotations?.[REVISION] ?? 0);
  const sorted = [...sets].sort((a, b) => rev(a) - rev(b));
  const newRS = sorted.filter((rs) => rsMatchesTemplate(rs, d)).at(-1);
  const old = sorted.filter((rs) => rs !== newRS);
  return { newRS, old };
}

// The deployment controller writes the revision of the current ReplicaSet onto the Deployment
// too (deployment.kubernetes.io/revision); Webernetes writes it onto the ReplicaSets only. So
// what kubectl shows of a Deployment takes it from them: the ReplicaSet of the current template,
// or, while a paused deployment has none for its changed template, the newest there is
// (k3s v1.34.1, 21 Dec 2026: revision 1 on a paused deployment whose image had been changed).
function revisionShown(d, sets) {
  const rev = (rs) => Number(rs?.metadata?.annotations?.[REVISION] ?? 0);
  const { newRS } = newAndOld(null, d, sets);
  const n = newRS ? rev(newRS) : Math.max(0, ...sets.map(rev));
  if (!n) return d;
  return { ...d, metadata: { ...d.metadata, annotations: { ...d.metadata.annotations, [REVISION]: String(n) } } };
}

async function describeOne(state, t, obj) {
  const events = await eventsFor(state, obj);
  if (t.kind === "Pod") return describePod(obj, events, now(state));
  if (t.kind === "Deployment") {
    const sets = await deploymentReplicaSets(state, obj);
    const { newRS, old } = newAndOld(state, obj, sets);
    const shown = revisionShown(obj, sets);
    // every old ReplicaSet, the empty ones too, oldest first:
    // "shop-5c78bd55d (2/2 replicas created), shop-84cb699497 (0/0 replicas created)" (k3s v1.34.1, 19 Dec 2026)
    const created = (rs) => Date.parse(rs.metadata?.creationTimestamp ?? 0) || 0;
    return describeDeployment(shown, [...old].sort((a, b) => created(a) - created(b)), newRS, events, now(state));
  }
  if (t.kind === "ReplicaSet") {
    const pods = (await listItems(state.cluster, findType("pods"), obj.metadata.namespace)).filter((p) => (p.metadata?.ownerReferences ?? []).some((r) => r.uid === obj.metadata.uid));
    return describeReplicaSet(obj, pods, events, now(state));
  }
  if (t.kind === "Service") {
    const slices = await state.cluster.api.discoveryv1
      .listNamespacedEndpointSlice({ namespace: obj.metadata.namespace })
      .then((l) => l.items.filter((s) => s.metadata?.labels?.["kubernetes.io/service-name"] === obj.metadata.name))
      .catch(() => []);
    return describeService(obj, slices, events, now(state));
  }
  if (t.kind === "EndpointSlice") return describeEndpointSlice(obj, events, now(state));
  if (t.kind === "Ingress") {
    // what stands in brackets after each "service:port": the addresses behind the Service
    const namespace = obj.metadata.namespace;
    const services = await listItems(state.cluster, findType("services"), namespace);
    const slices = await state.cluster.api.discoveryv1
      .listNamespacedEndpointSlice({ namespace })
      .then((l) => l.items)
      .catch(() => []);
    const backendOf = (b) => {
      const svc = services.find((x) => x.metadata.name === b.service.name);
      if (!svc) return `<error: services "${b.service.name}" not found>`;
      const want = b.service.port ?? {};
      const ports = svc.spec?.ports ?? [];
      // a port the Service does not have still lists the Service's pods (seen with 8080 against 80)
      const port = ports.find((x) => (want.name ? x.name === want.name : x.port === want.number)) ?? ports[0] ?? {};
      const text = formatEndpoints(slices.filter((x) => x.metadata?.labels?.["kubernetes.io/service-name"] === svc.metadata.name), port);
      return text === "<none>" ? "" : text;
    };
    return describeIngress(obj, backendOf, events, now(state));
  }
  if (t.kind === "IngressClass") {
    const pad = (k) => (k + ":").padEnd(14);
    const labels = Object.entries(obj.metadata.labels ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`);
    const notes = Object.entries(obj.metadata.annotations ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}: ${v}`);
    const block = (k, list) => `${pad(k)}${list.length ? list.join("\n" + " ".repeat(14)) : "<none>"}\n`;
    return `${pad("Name")}${obj.metadata.name}\n${block("Labels", labels)}${block("Annotations", notes)}${pad("Controller")}${obj.spec?.controller ?? ""}\n${pad("Events")}<none>\n`;
  }
  if (t.kind === "Node") {
    // every pod on the node that has not finished, all namespaces, by namespace and name
    const pods = (await listItems(state.cluster, findType("pods"), undefined)).filter((p) => p.spec?.nodeName === obj.metadata.name && p.status?.phase !== "Succeeded" && p.status?.phase !== "Failed");
    return describeNode(obj, pods, events, now(state));
  }
  // Generic describer: metadata and the object as YAML.
  const lines = [`Name:         ${obj.metadata.name}\n`];
  if (t.namespaced) lines.push(`Namespace:    ${obj.metadata.namespace}\n`);
  lines.push(`Labels:       ${formatLabels(obj.metadata.labels).split(",").join("\n              ")}\n`);
  const body = toOutput(obj);
  delete body.metadata;
  delete body.apiVersion;
  delete body.kind;
  if (t.kind === "Secret" || t.kind === "ConfigMap") {
    // kubectl never shows its own last-applied annotation here
    const notes = Object.entries(obj.metadata.annotations ?? {}).filter(([k]) => k !== LAST_APPLIED);
    // a long value goes on its own line, cut at 138 characters (kubectl's describe, k3s v1.34.1)
    const note = ([k, v]) => (k.length + String(v).length + 2 > 140 ? `${k}:\n                ${String(v).length > 138 ? String(v).slice(0, 138) + "..." : v}` : `${k}: ${v}`);
    lines.push(`Annotations:  ${notes.length ? notes.map(note).join("\n              ") : "<none>"}\n`);
  }
  if (t.kind === "Secret") {
    // sizes only, never the values; no Events line (k3s v1.34.1)
    lines.push(`\nType:  ${obj.type}\n\nData\n====\n`);
    const keys = Object.keys(obj.data ?? {}).sort();
    const wide = Math.max(0, ...keys.map((k) => k.length)) + 1;
    for (const k of keys) {
      const v = obj.data[k];
      lines.push(`${(k + ":").padEnd(wide)}  ${Math.floor((v.length * 3) / 4) - (v.endsWith("==") ? 2 : v.endsWith("=") ? 1 : 0)} bytes\n`);
    }
    return lines.join("");
  } else if (t.kind === "ConfigMap") {
    lines.push(`\nData\n====\n`);
    for (const k of Object.keys(obj.data ?? {}).sort()) lines.push(`${k}:\n----\n${obj.data[k]}\n\n`);
    lines.push(`\nBinaryData\n====\n`);
  } else {
    lines.push(yaml.stringify(body));
  }
  lines.push(events.length ? "" : "\nEvents:  <none>\n");
  return lines.join("");
}

async function cmdDescribe(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    { ...NS_FLAGS, "all-namespaces": { short: "A", type: "bool" }, selector: { short: "l", type: "string" } },
    "kubectl describe",
  );
  const reqs = resourceArgs(positional);
  if (reqs.length === 0) throw new CmdError("You must specify the type of resource to describe. Use \"kubectl api-resources\" for a complete list of supported resources.");
  const namespace = ns(state, flags);
  const selector = flags.selector ? parseSelector(flags.selector) : null;
  const outputs = [];
  let failed = false;
  for (const r of reqs) {
    let objs = [];
    if (r.names) {
      for (const name of r.names) {
        try {
          objs.push(await readItem(state.cluster, r.type, r.type.namespaced ? namespace : undefined, name));
        } catch (e) {
          if (!isNotFound(e)) throw e;
          io.err(`Error from server (NotFound): ${qualifiedResource(r.type)} "${name}" not found\n`);
          failed = true;
        }
      }
    } else {
      objs = await listItems(state.cluster, r.type, r.type.namespaced && !flags["all-namespaces"] ? namespace : undefined);
      if (selector) objs = objs.filter((o) => matchesSelector(selector, o.metadata?.labels));
      if (objs.length === 0) io.err(r.type.namespaced ? `No resources found in ${namespace} namespace.\n` : "No resources found\n");
    }
    for (const o of objs) outputs.push(await describeOne(state, r.type, o));
  }
  io.out(outputs.join("\n\n"));
  return failed ? 1 : 0;
}

// ---------------------------------------------------------------------------
// logs
// ---------------------------------------------------------------------------

function rawContainerId(id) {
  return String(id ?? "").replace(/^[a-z]+:\/\//, "");
}

async function podForTarget(state, target, namespace, io) {
  if (target.includes("/")) {
    const [tn, name] = target.split("/");
    const t = typeOrThrow(tn);
    if (t.kind === "Pod") return readOrNotFound(state, t, namespace, name);
    if (t.kind === "Deployment" || t.kind === "ReplicaSet" || t.kind === "Service") {
      const obj = await readOrNotFound(state, t, namespace, name);
      const sel = t.kind === "Service" ? obj.spec?.selector ?? {} : obj.spec?.selector?.matchLabels ?? {};
      const reqs = Object.entries(sel).map(([key, v]) => ({ key, op: "=", values: [v] }));
      const pods = (await listItems(state.cluster, findType("pods"), namespace)).filter((p) => matchesSelector(reqs, p.metadata?.labels));
      if (pods.length === 0) throw new CmdError(`timed out waiting for the condition`);
      if (pods.length > 1) io.err(`Found ${pods.length} pods, using pod/${pods[0].metadata.name}\n`);
      return pods[0];
    }
    throw new CmdError(`cannot get the logs from ${kindString(t)}`);
  }
  return readOrNotFound(state, findType("pods"), namespace, target);
}

async function readOrNotFound(state, t, namespace, name) {
  try {
    return await readItem(state.cluster, t, t.namespaced ? namespace : undefined, name);
  } catch (e) {
    if (isNotFound(e)) throw notFound(t, name);
    throw e;
  }
}

function pickContainer(pod, requested, io) {
  const containers = pod.spec?.containers ?? [];
  if (requested) {
    if (!containers.some((c) => c.name === requested)) {
      throw new CmdError(`container ${requested} is not valid for pod ${pod.metadata.name}`);
    }
    return requested;
  }
  if (containers.length === 1) return containers[0].name;
  const annotated = pod.metadata?.annotations?.["kubectl.kubernetes.io/default-container"];
  const name = annotated && containers.some((c) => c.name === annotated) ? annotated : containers[0].name;
  io.err(`Defaulted container "${name}" out of: ${containers.map((c) => c.name).join(", ")}\n`);
  return name;
}

async function cmdLogs(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    {
      ...NS_FLAGS,
      container: { short: "c", type: "string" },
      previous: { short: "p", type: "bool" },
      tail: { type: "int", default: -1 },
      timestamps: { type: "bool" },
      follow: { short: "f", type: "bool" },
    },
    "kubectl logs",
  );
  if (flags.follow) throw new CmdError("--follow is not supported by kubectl-sim; run the command again to see new lines");
  if (positional.length === 0) throw new CmdError("expected POD or TYPE/NAME is a required argument for the logs command\nSee 'kubectl logs -h' for help and examples");
  const namespace = ns(state, flags);
  let pod;
  try {
    pod = await podForTarget(state, positional[0], namespace, io);
  } catch (e) {
    // kubectl logs POD (no TYPE/) words a missing pod its own way (k3s v1.34.1).
    if (e instanceof ServerError && e.reason === "NotFound" && !positional[0].includes("/")) {
      throw new CmdError(`error from server (NotFound): pods "${positional[0]}" not found in namespace "${namespace}"`);
    }
    throw e;
  }
  if (positional.length > 1 && !flags.container) flags.container = positional[1];
  const cname = pickContainer(pod, flags.container, io);
  // a pod the scheduler has not placed has no container anywhere: kubectl prints nothing and
  // exits 0 (k3s v1.34.1, 20 Dec 2026)
  if (!pod.spec?.nodeName && !flags.previous) return 0;
  const cs = (pod.status?.containerStatuses ?? []).find((s) => s.name === cname);
  const podName = pod.metadata.name;
  let id;
  if (flags.previous) {
    id = cs?.lastState?.terminated?.containerID;
    if (!id) throw new ServerError("BadRequest", `previous terminated container "${cname}" in pod "${podName}" not found`);
  } else {
    const st = cs?.state ?? {};
    if (st.running || st.terminated) id = cs.containerID;
    else if (cs?.lastState?.terminated) id = cs.lastState.terminated.containerID;
    else {
      const reason = st.waiting?.reason ?? "ContainerCreating";
      if (reason === "ErrImagePull" || reason === "ImagePullBackOff") {
        throw new ServerError("BadRequest", `container "${cname}" in pod "${podName}" is waiting to start: image can't be pulled`);
      }
      throw new ServerError("BadRequest", `container "${cname}" in pod "${podName}" is waiting to start: ${reason}`);
    }
  }
  const log = containerLog(state.cluster, rawContainerId(id));
  // Not modelled: for `tail /dev/zero`, killed for memory in the second it started, a real
  // `logs --previous` printed "unable to retrieve container logs for containerd://<id>" (k3s
  // v1.34.1, 20 Dec 2026). An empty log alone is not the cause: a `sleep` killed after a minute
  // gave an empty answer (19 Dec 2026). Here both are empty.
  let lines = [];
  for (const e of log?.entries ?? []) {
    const parts = e.text.split(/(?<=\n)/);
    for (const p of parts) {
      if (p === "") continue;
      lines.push(flags.timestamps ? `${new Date(e.t).toISOString().replace("Z", "000000Z")} ${p}` : p);
    }
  }
  if (flags.tail >= 0) lines = flags.tail === 0 ? [] : lines.slice(-flags.tail);
  io.out(lines.join(""));
  return 0;
}

// ---------------------------------------------------------------------------
// apply / create -f
// ---------------------------------------------------------------------------

class InvalidError extends Error {}

async function readManifests(state, paths) {
  const docs = [];
  for (const p of paths) {
    if (p === "-") throw new CmdError("reading from stdin is not supported by kubectl-sim; write the manifest to a file first");
    if (/^https?:\/\//.test(p)) throw new CmdError(`unable to read URL "${p}": kubectl-sim has no network access`);
    let files = [];
    const direct = await state.fs.readFile(p);
    if (direct !== undefined) files = [[p, direct]];
    else {
      const inDir = (state.fs.listDir ? await state.fs.listDir(p) : []).filter((f) => /\.(ya?ml|json)$/.test(f));
      if (inDir.length === 0) throw new CmdError(`the path "${p}" does not exist`);
      for (const f of inDir) files.push([f, await state.fs.readFile(f)]);
    }
    for (const [path, text] of files) {
      let parsed;
      try {
        parsed = text.trim().startsWith("{") ? [JSON.parse(text)] : yaml.parseAllDocuments(text);
      } catch (e) {
        throw new CmdError(`error parsing ${path}: error converting YAML to JSON: ${e.message}`);
      }
      for (const obj of parsed) {
        if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
          throw new CmdError(`error validating "${path}": error validating data: invalid object to validate; if you choose to ignore these errors, turn validation off with --validate=false`);
        }
        if (obj.kind === "List" && Array.isArray(obj.items)) for (const item of obj.items) docs.push({ path, obj: item });
        else docs.push({ path, obj });
      }
    }
  }
  return docs;
}

function checkObject(state, doc, flags) {
  const { obj, path } = doc;
  const missing = [];
  if (!obj.apiVersion) missing.push("apiVersion not set");
  if (!obj.kind) missing.push("kind not set");
  if (missing.length) {
    throw new CmdError(`error validating "${path}": error validating data: [${missing.join(", ")}]; if you choose to ignore these errors, turn validation off with --validate=false`);
  }
  let t = findTypeByKind(obj.kind, obj.apiVersion);
  const name = obj.metadata?.name ?? "";
  let badKind;
  if (!t) {
    // kubectl's REST mapper matches the kind case-insensitively ("pod"), so the
    // object reaches the API server, whose scheme does not (k3s v1.34.1).
    t = TYPES.find((x) => x.kind.toLowerCase() === String(obj.kind).toLowerCase() && x.apiVersion === obj.apiVersion);
    if (t) {
      const version = String(obj.apiVersion).split("/").at(-1);
      badKind = `${obj.kind} in version "${version}" cannot be handled as a ${t.kind}: no kind "${obj.kind}" is registered for version "${obj.apiVersion}" in scheme "k8s.io/apimachinery@v1.34.1/pkg/runtime/scheme.go:110"`;
    }
  }
  if (!t) {
    throw new CmdError(`resource mapping not found for name: "${name}" namespace: "${obj.metadata?.namespace ?? ""}" from "${path}": no matches for kind "${obj.kind}" in version "${obj.apiVersion}"\nensure CRDs are installed first`);
  }
  if (!name) throw new CmdError("resource name may not be empty");
  const flagNs = flags.namespace;
  let namespace;
  if (t.namespaced) {
    const objNs = obj.metadata?.namespace;
    if (objNs && flagNs && objNs !== flagNs) {
      throw new CmdError(`the namespace from the provided object "${objNs}" does not match the namespace "${flagNs}". You must pass '--namespace=${objNs}' to perform this operation.`);
    }
    namespace = objNs || flagNs || state.defaultNamespace;
  }
  return { t, name, namespace, badKind };
}

// ValidatePodUpdate (pkg/apis/core/validation): on a live Pod only container
// images, activeDeadlineSeconds, added tolerations and the grace period may
// change. The API server also prints a diff of the spec; we do not.
const POD_UPDATE_FORBIDDEN =
  "spec: Forbidden: pod updates may not change fields other than `spec.containers[*].image`,`spec.initContainers[*].image`,`spec.activeDeadlineSeconds`,`spec.tolerations` (only additions to existing tolerations),`spec.terminationGracePeriodSeconds` (allow it to be set to 1 if it was previously negative)";

function podUpdateForbidden(oldSpec, newSpec) {
  const a = structuredClone(oldSpec ?? {});
  const b = newSpec ?? {};
  for (const key of ["containers", "initContainers"]) {
    if ((a[key]?.length ?? 0) !== (b[key]?.length ?? 0)) return true;
    (a[key] ?? []).forEach((c, i) => (c.image = b[key][i].image));
  }
  const kept = (a.tolerations ?? []).every((t) => (b.tolerations ?? []).some((u) => canonicalJson(u) === canonicalJson(t)));
  if (!kept) return true;
  a.tolerations = b.tolerations;
  a.activeDeadlineSeconds = b.activeDeadlineSeconds;
  a.terminationGracePeriodSeconds = b.terminationGracePeriodSeconds;
  return canonicalJson(a) !== canonicalJson(b);
}

function prepared(obj, t, namespace) {
  const o = structuredClone(obj);
  o.metadata = { ...(o.metadata ?? {}) };
  if (t.namespaced) o.metadata.namespace = namespace;
  else delete o.metadata.namespace;
  delete o.status;
  if (o.metadata.creationTimestamp === null) delete o.metadata.creationTimestamp;
  if (o.spec?.template?.metadata?.creationTimestamp === null) delete o.spec.template.metadata.creationTimestamp;
  return applyDefaults(o);
}

function stripLastApplied(o) {
  const c = structuredClone(o);
  if (c.metadata?.annotations) {
    delete c.metadata.annotations[LAST_APPLIED];
    if (Object.keys(c.metadata.annotations).length === 0) delete c.metadata.annotations;
  }
  return c;
}

function canonicalJson(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v instanceof Date ? v.toISOString() : v);
}

async function nsExists(state, namespace) {
  try {
    await state.cluster.api.corev1.readNamespace({ name: namespace });
    return true;
  } catch (e) {
    if (isNotFound(e)) return false;
    throw e;
  }
}

async function applyObject(state, t, namespace, desired) {
  const withAnnotation = structuredClone(desired);
  if (t.kind === "ConfigMap" || t.kind === "Secret" || t.kind === "Ingress") {
    // kubectl writes the object it was given, keys sorted, with an (empty) annotations map
    const given = stripLastApplied(desired);
    given.metadata = { annotations: {}, ...given.metadata };
    withAnnotation.metadata.annotations = {
      ...(withAnnotation.metadata.annotations ?? {}),
      [LAST_APPLIED]: canonicalJson(given) + "\n",
    };
    let exists = true;
    try {
      await t.read(state.cluster, namespace, desired.metadata.name);
    } catch (e) {
      if (!isNotFound(e)) throw e;
      exists = false;
    }
    if (exists) await t.replace(state.cluster, namespace, withAnnotation);
    else await t.create(state.cluster, namespace, withAnnotation);
    return;
  }
  await state.cluster.apply([desired]);
  // Webernetes's apply diffs the file against the last-applied annotation only, so after a
  // `rollout undo` the same file changed nothing. A real apply also compares with the live
  // template and writes the file's containers back (k3s v1.34.1, 26 Dec 2026).
  if (desired.spec?.template?.spec?.containers) {
    const live = await t.read(state.cluster, namespace, desired.metadata.name).catch(() => null);
    if (live && !templateMatchesLive(desired, live)) {
      await updateWithRetry(state, t, namespace, desired.metadata.name, (obj) => {
        const cs = obj.spec?.template?.spec?.containers ?? [];
        desired.spec.template.spec.containers.forEach((want, i) => {
          if (!cs[i]) return;
          for (const k of ["image", "command", "args", "env"]) {
            if (want[k] === undefined) delete cs[i][k];
            else cs[i][k] = structuredClone(want[k]);
          }
        });
      });
    }
  }
  // `type: Recreate` over a deployment that had rollingUpdate figures (written, or filled in by
  // the API server): kubectl's patch drops them, and the stored strategy is {"type":"Recreate"}
  // (k3s v1.34.1, 21 Dec 2026). Webernetes's merge keeps what the file does not name.
  if (t.kind === "Deployment" && desired.spec?.strategy?.type === "Recreate") {
    await updateWithRetry(state, t, namespace, desired.metadata.name, (obj) => {
      if (!obj.spec?.strategy?.rollingUpdate) return false;
      delete obj.spec.strategy.rollingUpdate;
    });
  }
}

async function cmdApply(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    { ...NS_FLAGS, filename: { short: "f", type: "array" }, recursive: { short: "R", type: "bool" }, "dry-run": { type: "string" }, output: { short: "o", type: "string" } },
    "kubectl apply",
  );
  // `kubectl apply web.yaml`, the -f forgotten (k3s v1.34.1, 22 Dec 2026)
  if (positional.length) throw new CmdError(`Unexpected args: [${positional.join(" ")}]\nSee 'kubectl apply -h' for help and examples`);
  if (flags.filename.length === 0) throw new CmdError("must specify one of -f and -k");
  return applyOrCreateFiles(state, flags, io, "apply");
}

async function applyOrCreateFiles(state, flags, io, mode) {
  const docs = await readManifests(state, flags.filename);
  if (docs.length === 0) throw new CmdError("no objects passed to " + mode);
  const dryRun = flags["dry-run"] === "client" || flags["dry-run"] === "server" || flags["dry-run"] === "true";
  let failed = false;
  for (const doc of docs) {
    const { t, name, namespace, badKind } = checkObject(state, doc, flags);
    if (badKind) {
      io.err(`Error from server (BadRequest): error when creating "${doc.path}": ${badKind}\n`);
      failed = true;
      continue;
    }
    const unknown = unknownFields(doc.obj);
    const undecodable = unknown.length ? `strict decoding error: ${unknown.map((f) => `unknown field "${f}"`).join(", ")}` : decodeError(doc.obj);
    if (undecodable) {
      const version = String(doc.obj.apiVersion).split("/").at(-1);
      io.err(`Error from server (BadRequest): error when creating "${doc.path}": ${t.kind} in version "${version}" cannot be handled as a ${t.kind}: ${undecodable}\n`);
      failed = true;
      continue;
    }
    const desired = prepared(doc.obj, t, namespace);
    const invalid = validate(desired) ?? (await nodePortTaken(state, desired));
    if (invalid) {
      io.err(`The ${t.kind} "${name}" is invalid: ${invalid}\n`);
      failed = true;
      continue;
    }
    if (t.namespaced && !(await nsExists(state, namespace))) {
      io.err(`Error from server (NotFound): error when creating "${doc.path}": namespaces "${namespace}" not found\n`);
      failed = true;
      continue;
    }
    let existing;
    try {
      existing = await t.read(state.cluster, namespace, name);
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
    if (mode === "create" && existing) {
      io.err(`Error from server (AlreadyExists): error when creating "${doc.path}": ${qualifiedResource(t)} "${name}" already exists\n`);
      failed = true;
      continue;
    }
    let verb = "created";
    if (existing) {
      const last = existing.metadata?.annotations?.[LAST_APPLIED];
      let same = false;
      if (last) {
        try {
          same = canonicalJson(stripLastApplied(JSON.parse(last))) === canonicalJson(stripLastApplied(desired));
        } catch {
          same = false;
        }
      } else if (mode === "apply" && (t.kind === "ConfigMap" || t.kind === "Secret" || t.kind === "Ingress")) {
        // made by `kubectl create`, so there is nothing to compare with (k3s v1.34.1, 18 Dec 2026)
        io.err(
          `Warning: resource ${t.resource}/${name} is missing the kubectl.kubernetes.io/last-applied-configuration annotation which is required by kubectl apply. kubectl apply should only be used on resources created declaratively by either kubectl create --save-config or kubectl apply. The missing annotation will be patched automatically.\n`,
        );
      }
      // A three-way merge also looks at the live object: after `rollout undo` the live template is
      // the old one while the annotation still holds the file, so applying the same file again is
      // "configured" and rolls it out once more (k3s v1.34.1, 26 Dec 2026). Here: the containers'
      // image, command, args and env of a workload's pod template.
      if (same && !templateMatchesLive(desired, existing)) same = false;
      // stringData is never stored, so a Secret written with it always differs from the live one
      if (t.kind === "Secret" && Object.keys(desired.stringData ?? {}).length) same = false;
      verb = same ? "unchanged" : "configured";
      if (t.kind === "Pod" && verb === "configured" && last && flags["dry-run"] !== "client") {
        let oldSpec;
        try {
          oldSpec = JSON.parse(last).spec;
        } catch {
          oldSpec = undefined;
        }
        if (oldSpec && podUpdateForbidden(oldSpec, desired.spec)) {
          io.err(`The Pod "${name}" is invalid: ${POD_UPDATE_FORBIDDEN}\n`);
          failed = true;
          continue;
        }
      }
    }
    if (!dryRun && verb !== "unchanged") {
      try {
        await applyObject(state, t, namespace, desired);
      } catch (e) {
        if (isConflict(e)) {
          io.err(`Error from server (Conflict): error when applying patch: ${e.message}\n`);
          failed = true;
          continue;
        }
        io.err(`Error from server: error when ${existing ? "applying patch" : "creating"} "${doc.path}": ${e.message}\n`);
        failed = true;
        continue;
      }
    }
    if (verb !== "unchanged" && flags["dry-run"] !== "client") for (const note of resourceWarnings(desired)) io.err(`Warning: ${note}\n`);
    if (flags.output === "name") io.out(`${kindString(t)}/${name}\n`);
    else io.out(`${kindString(t)}/${name} ${verb}${dryRun ? ` (${flags["dry-run"] === "server" ? "server dry run" : "dry run"})` : ""}\n`);
  }
  await letControllersReact();
  return failed ? 1 : 0;
}

// A node port belongs to one Service in the whole cluster: asking for one that is taken is
// refused ("provided port is already allocated").
async function nodePortTaken(state, desired) {
  if (desired.kind !== "Service") return undefined;
  const wanted = (desired.spec?.ports ?? []).map((p, i) => [p.nodePort, i]).filter(([n]) => n);
  if (wanted.length === 0) return undefined;
  const all = (await state.cluster.api.corev1.listServiceForAllNamespaces({})).items ?? [];
  const taken = new Set();
  for (const svc of all) {
    if (svc.metadata.name === desired.metadata.name && svc.metadata.namespace === desired.metadata.namespace) continue;
    for (const p of svc.spec?.ports ?? []) if (p.nodePort) taken.add(p.nodePort);
  }
  const errs = wanted.filter(([n]) => taken.has(n)).map(([n, i]) => `spec.ports[${i}].nodePort: Invalid value: ${n}: provided port is already allocated`);
  if (errs.length === 0) return undefined;
  return errs.length === 1 ? errs[0] : "\n" + errs.map((e) => `* ${e}`).join("\n");
}

// On a real cluster the scheduler and kubelet act within milliseconds of a
// create, so the next command already sees the pod Pending/ContainerCreating
// on a node. Let the simulator's pending promise chains run, without moving
// the clock.
// An API call can wait on one of the cluster's own locks: a pod's address is being released
// while the garbage collector deletes the same pod, say. Those waits run on the cluster's clock,
// and with the clock stepped by hand nothing moves it — `kubectl delete deployment` then never
// came back (seen 21 Dec 2026, a deployment deleted in the second its pods were made). So a call
// that has not answered after sixty turns of the event loop gets the clock nudged, 50 ms at a
// time, as it would have moved on a real cluster.
async function unstuck(state, promise) {
  let done = false;
  const quiet = promise.then(
    () => {
      done = true;
    },
    () => {
      done = true;
    },
  );
  // Each wait ends the moment the call answers, so a call that answers by itself (nearly all of
  // them) goes on exactly when it did before this guard existed.
  for (let i = 0; i < 60 && !done; i++) await Promise.race([quiet, settle()]);
  for (let i = 0; i < 200 && !done; i++) await Promise.race([quiet, state.tick(50)]);
  return promise;
}

// Turns of the event loop for the controllers, until `done()` — the clock does not move.
async function untilControllers(done, turns = 60) {
  for (let i = 0; i < turns; i++) {
    if (await done()) return true;
    await settle();
  }
  return false;
}

async function letControllersReact() {
  for (let i = 0; i < 4; i++) await settle();
}

// ---------------------------------------------------------------------------
// create
// ---------------------------------------------------------------------------

function dryRunPrint(state, flags, io, t, obj) {
  const fmt = flags.output;
  if (fmt === "yaml" || fmt === "json") {
    io.out(printObjects([obj], fmt, true));
    return;
  }
  if (fmt === "name") {
    io.out(`${kindString(t)}/${obj.metadata.name}\n`);
    return;
  }
  io.out(`${kindString(t)}/${obj.metadata.name} created (dry run)\n`);
}

function containerNameFromImage(image) {
  let name = image.split("/").at(-1);
  name = name.split(":")[0].split("@")[0];
  if (/[_.]/.test(name)) name = name.replace(/[_.]/g, "-") + "-" + "x7k2q";
  return name;
}

async function createAndReport(state, flags, io, t, obj) {
  const dryRun = flags["dry-run"] && flags["dry-run"] !== "none";
  if (dryRun) {
    dryRunPrint(state, flags, io, t, obj);
    return 0;
  }
  const namespace = t.namespaced ? obj.metadata.namespace || ns(state, flags) : undefined;
  const desired = prepared(obj, t, namespace);
  const invalid = validate(desired);
  if (invalid) throw new InvalidError(`The ${t.kind} "${obj.metadata.name}" is invalid: ${invalid}`);
  if (t.namespaced && !(await nsExists(state, namespace))) throw new ServerError("NotFound", `namespaces "${namespace}" not found`);
  try {
    await t.read(state.cluster, namespace, obj.metadata.name);
    throw new ServerError("AlreadyExists", `${qualifiedResource(t)} "${obj.metadata.name}" already exists`);
  } catch (e) {
    if (!isNotFound(e)) throw e;
  }
  if (t.create) await t.create(state.cluster, namespace, desired);
  else await createViaApi(state, t, namespace, desired);
  await letControllersReact();
  if (flags.output === "yaml" || flags.output === "json") {
    io.out(printObjects([await readItem(state.cluster, t, namespace, obj.metadata.name)], flags.output, true));
  } else if (flags.output === "name") io.out(`${kindString(t)}/${obj.metadata.name}\n`);
  else io.out(`${kindString(t)}/${obj.metadata.name} created\n`);
  return 0;
}

async function createViaApi(state, t, namespace, body) {
  const c = state.cluster.api;
  switch (t.kind) {
    case "Namespace":
      return c.corev1.createNamespace({ body });
    case "Pod":
      return c.corev1.createNamespacedPod({ namespace, body });
    case "Service":
      return c.corev1.createNamespacedService({ namespace, body });
    case "Deployment":
      return c.appsv1.createNamespacedDeployment({ namespace, body });
    case "ReplicaSet":
      return c.appsv1.createNamespacedReplicaSet({ namespace, body });
    default:
      throw new CmdError(`creating ${t.resource} is not supported`);
  }
}

const CONFIG_KEY = /^[-._a-zA-Z0-9]+$/;
// kind: "ConfigMap" or "Secret"; the wording is kubectl's own (k3s v1.34.1, 18 Dec 2026)
function addConfigKey(data, k, v, kind, name) {
  if (!CONFIG_KEY.test(k)) {
    const rule = "a valid config key must consist of alphanumeric characters, '-', '_' or '.' (e.g. 'key.name',  or 'KEY_NAME',  or 'key-name', regex used for validation is '[-._a-zA-Z0-9]+')";
    // kubectl's two messages are not worded alike
    throw new CmdError(kind === "ConfigMap" ? `"${k}" is not a valid key name for a ConfigMap: ${rule}` : `"${k}" is not valid key name for a Secret ${rule}`);
  }
  if (k in data) throw new CmdError(kind === "ConfigMap" ? `cannot add key "${k}", another key by that name already exists in Data for ConfigMap "${name}"` : `cannot add key ${k}, another key by that name already exists`);
  data[k] = v;
}

function parseLiterals(list, kind, name) {
  const data = {};
  for (const item of list) {
    const eq = item.indexOf("=");
    if (eq <= 0) throw new CmdError(`invalid literal source ${item}, expected key=value`);
    addConfigKey(data, item.slice(0, eq), item.slice(eq + 1), kind, name);
  }
  return data;
}

// KEY=value lines of an env file (--from-env-file); blank lines and # comments are skipped
function parseEnvFile(text, data, kind, name) {
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    addConfigKey(data, eq < 0 ? line : line.slice(0, eq), eq < 0 ? "" : line.slice(eq + 1), kind, name);
  }
}

// `kubectl create configmap|secret generic`: kubectl wraps what the server said in its own words
async function createConfigObject(state, flags, io, t, obj, label) {
  try {
    return await createAndReport(state, flags, io, t, obj);
  } catch (e) {
    if (e instanceof InvalidError) throw new CmdError(`failed to create ${label} ${e.message.replace(/^The /, "")}`);
    if (e instanceof ServerError && e.reason === "AlreadyExists") throw new CmdError(`failed to create ${label} ${e.message}`);
    throw e;
  }
}

const CREATE_SECRET_HELP = `Create a secret with specified type.

 A docker-registry type secret is for accessing a container registry.

 A generic type secret indicate an Opaque secret type.

 A tls type secret holds TLS certificate and its associated key.

Available Commands:
  docker-registry   Create a secret for use with a Docker registry
  generic           Create a secret from a local file, directory, or literal value
  tls               Create a TLS secret

Usage:
  kubectl create secret (docker-registry | generic | tls) [options]

Use "kubectl create secret <command> --help" for more information about a given command.
Use "kubectl options" for a list of global command-line options (applies to all commands).
`;

// `kubectl create ingress NAME --rule=host/path=service:port[,tls[=secret]]` (create_ingress.go).
// Its own flags and nothing else: `--rules` is an unknown flag, `--image` too.
const INGRESS_RULE = /^([\w*\-.]*)(\/.*)=([\w-]+):([\w-]+)(,tls(?:=([\w-]+))?)?$/;
async function createIngress(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    { ...NS_FLAGS, rule: { type: "array" }, class: { type: "string" }, "default-backend": { type: "string" }, annotation: { type: "array" }, "dry-run": { type: "string" }, output: { short: "o", type: "string" } },
    "kubectl create ingress",
  );
  const names = positional.slice(1);
  if (names.length !== 1) throw new CmdError(`exactly one NAME is required, got ${names.length}\nSee 'kubectl create ingress -h' for help and examples`);
  const name = names[0];
  if (!flags["default-backend"] && flags.rule.length === 0) {
    throw new CmdError("not enough information provided: every ingress has to either specify a default-backend (which catches all traffic) or a list of rules (which catch specific paths)");
  }
  const backendPort = (text) => (/^\d+$/.test(text) ? { number: Number(text) } : { name: text });
  const spec = {};
  if (flags.class !== undefined) spec.ingressClassName = flags.class;
  if (flags["default-backend"]) {
    const m = /^([\w-]+):([\w-]+)$/.exec(flags["default-backend"]);
    if (!m) throw new CmdError(`default-backend should be in format servicename:serviceport`);
    spec.defaultBackend = { service: { name: m[1], port: backendPort(m[2]) } };
  }
  const rules = [];
  const tls = [];
  for (const text of flags.rule) {
    const m = INGRESS_RULE.exec(text);
    if (!m) throw new CmdError(`rule ${text} is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]`);
    const [, host, rawPath, svc, port, isTls, secret] = m;
    // a path that ends in * is a Prefix of what stands before the star; any other is Exact
    const prefix = rawPath.endsWith("*");
    const path = { backend: { service: { name: svc, port: backendPort(port) } }, path: prefix ? rawPath.slice(0, -1) : rawPath, pathType: prefix ? "Prefix" : "Exact" };
    let rule = rules.find((r) => (r.host ?? "") === host);
    if (!rule) rules.push((rule = { ...(host ? { host } : {}), http: { paths: [] } }));
    rule.http.paths.push(path);
    if (isTls) {
      const entry = tls.find((t) => (t.secretName ?? "") === (secret ?? ""));
      if (entry) entry.hosts.push(host);
      else tls.push({ hosts: [host], ...(secret ? { secretName: secret } : {}) });
    }
  }
  if (rules.length) spec.rules = rules;
  if (tls.length) spec.tls = tls;
  const annotations = {};
  for (const a of flags.annotation) {
    const eq = a.indexOf("=");
    if (eq <= 0) throw new CmdError(`annotation ${a} is invalid and should be in format key=[value]`);
    annotations[a.slice(0, eq)] = a.slice(eq + 1);
  }
  const obj = {
    apiVersion: "networking.k8s.io/v1",
    kind: "Ingress",
    metadata: { ...(Object.keys(annotations).length ? { annotations } : {}), name, ...(flags.namespace ? { namespace: ns(state, flags) } : {}) },
    spec,
    status: { loadBalancer: {} },
  };
  try {
    return await createAndReport(state, flags, io, findType("ingresses"), obj);
  } catch (e) {
    // error: failed to create ingress: Ingress.networking.k8s.io "bad" is invalid: spec.rules[0].host: …
    if (e instanceof InvalidError) throw new CmdError(`failed to create ingress: ${e.message.replace(/^The Ingress /, "Ingress.networking.k8s.io ")}`);
    if (e instanceof ServerError) throw new CmdError(`failed to create ingress: ${e.message}`);
    throw e;
  }
}

async function cmdCreate(state, args, io) {
  // the subcommand is the first word that is not a flag or a namespace flag's value
  const words = args.filter((a, i) => !a.startsWith("-") && !["-n", "--namespace"].includes(args[i - 1]));
  if (words[0] === "ingress" || words[0] === "ing") return createIngress(state, args, io);
  const spec = {
    ...NS_FLAGS,
    filename: { short: "f", type: "array" },
    image: { type: "array" },
    replicas: { short: "r", type: "int", default: 1 },
    port: { type: "int", default: -1 },
    "dry-run": { type: "string" },
    output: { short: "o", type: "string" },
    "from-literal": { type: "array" },
    "from-file": { type: "array" },
    "from-env-file": { type: "array" },
    type: { type: "string" },
  };
  const { flags, positional, dashArgs } = parseFlags(args, spec, "kubectl create");
  if (flags.filename.length) return applyOrCreateFiles(state, flags, io, "create");
  const [what, ...rest] = positional;
  if (!what) throw new CmdError("must specify one of -f and -k");
  const namespace = ns(state, flags);
  if (what === "deployment" || what === "deploy") {
    const name = rest[0];
    if (!name) throw new CmdError("exactly one NAME is required, got 0");
    if (flags.image.length === 0) throw new CmdError('required flag(s) "image" not set');
    const labels = { app: name };
    const containers = flags.image.map((image) => {
      const c = { image, name: containerNameFromImage(image), resources: {} };
      if (dashArgs?.length) c.command = dashArgs;
      return c;
    });
    if (flags.port >= 0) containers[0].ports = [{ containerPort: flags.port }];
    const obj = {
      apiVersion: "apps/v1",
      kind: "Deployment",
      metadata: { labels, name, ...(flags.namespace ? { namespace } : {}) },
      spec: {
        replicas: flags.replicas,
        selector: { matchLabels: { ...labels } },
        strategy: {},
        template: { metadata: { labels: { ...labels } }, spec: { containers } },
      },
      status: {},
    };
    // `create deployment` wraps the API's error in its own words (k3s v1.34.1):
    // error: failed to create deployment: deployments.apps "web" already exists
    try {
      return await createAndReport(state, flags, io, findType("deployments"), obj);
    } catch (e) {
      if (e instanceof ServerError) throw new CmdError(`failed to create deployment: ${e.message}`);
      throw e;
    }
  }
  if (what === "namespace" || what === "ns") {
    const name = rest[0];
    if (!name) throw new CmdError("exactly one NAME is required, got 0");
    return createAndReport(state, flags, io, findType("namespaces"), { apiVersion: "v1", kind: "Namespace", metadata: { name }, spec: {}, status: {} });
  }
  if (what === "configmap" || what === "cm") {
    if (rest.length !== 1) throw new CmdError(`exactly one NAME is required, got ${rest.length}\nSee 'kubectl create configmap -h' for help and examples`);
    const name = rest[0];
    const data = parseLiterals(flags["from-literal"], "ConfigMap", name);
    for (const f of flags["from-file"]) {
      const [key, path] = f.includes("=") ? f.split("=") : [f.split("/").at(-1), f];
      const text = await state.fs.readFile(path);
      if (text === undefined) throw new CmdError(`error reading ${path}: no such file or directory`);
      addConfigKey(data, key, text, "ConfigMap", name);
    }
    for (const path of flags["from-env-file"]) {
      const text = await state.fs.readFile(path);
      if (text === undefined) throw new CmdError(`error reading ${path}: no such file or directory`);
      parseEnvFile(text, data, "ConfigMap", name);
    }
    const body = { apiVersion: "v1", ...(Object.keys(data).length ? { data } : {}), kind: "ConfigMap", metadata: { name, ...(flags.namespace ? { namespace } : {}) } };
    return createConfigObject(state, flags, io, findType("configmaps"), body, "configmap:");
  }
  if (what === "secret") {
    const [sub, ...names] = rest;
    if (sub === undefined) {
      // kubectl prints the subcommand's help and fails (an unknown flag fails first)
      const flag = args.find((a) => a.startsWith("--"));
      if (flag) throw new CmdError(`unknown flag: ${flag.split("=")[0]}\nSee 'kubectl create secret --help' for usage.`);
      io.out(CREATE_SECRET_HELP);
      return 1;
    }
    if (sub !== "generic") {
      if (sub === "docker-registry" || sub === "tls") throw new CmdError(`kubectl-sim supports "create secret generic" only`);
      const flag = args.find((a) => a.startsWith("--"));
      if (flag) throw new CmdError(`unknown flag: ${flag.split("=")[0]}\nSee 'kubectl create secret --help' for usage.`);
      io.out(CREATE_SECRET_HELP);
      return 1;
    }
    if (names.length !== 1) throw new CmdError(`exactly one NAME is required, got ${names.length}\nSee 'kubectl create secret generic -h' for help and examples`);
    const name = names[0];
    const lit = parseLiterals(flags["from-literal"], "Secret", name);
    const data = {};
    for (const [k, v] of Object.entries(lit)) data[k] = encodeBase64(v);
    for (const f of flags["from-file"]) {
      const [key, path] = f.includes("=") ? f.split("=") : [f.split("/").at(-1), f];
      const text = await state.fs.readFile(path);
      if (text === undefined) throw new CmdError(`error reading ${path}: no such file or directory`);
      addConfigKey(data, key, encodeBase64(text), "Secret", name);
    }
    for (const path of flags["from-env-file"]) {
      const text = await state.fs.readFile(path);
      if (text === undefined) throw new CmdError(`error reading ${path}: no such file or directory`);
      const plain = {};
      parseEnvFile(text, plain, "Secret", name);
      for (const [k, v] of Object.entries(plain)) addConfigKey(data, k, encodeBase64(v), "Secret", name);
    }
    // the dry-run YAML carries no type; the API server fills in Opaque when it stores the Secret
    const body = { apiVersion: "v1", ...(Object.keys(data).length ? { data } : {}), kind: "Secret", metadata: { name, ...(flags.namespace ? { namespace } : {}) }, ...(flags.type ? { type: flags.type } : {}) };
    return createConfigObject(state, flags, io, findType("secrets"), body, "secret");
  }
  throw new CmdError(`kubectl-sim cannot create "${what}"; supported: deployment, namespace, configmap, secret generic, -f FILE`);
}

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------

async function cmdRun(state, args, io) {
  const { flags, positional, dashArgs } = parseFlags(
    args,
    {
      ...NS_FLAGS,
      image: { type: "string" },
      restart: { type: "string", default: "Always" },
      port: { type: "string" },
      env: { type: "array" },
      labels: { short: "l", type: "string" },
      command: { type: "bool" },
      "dry-run": { type: "string" },
      output: { short: "o", type: "string" },
      rm: { type: "bool" },
      stdin: { short: "i", type: "bool" },
      tty: { short: "t", type: "bool" },
    },
    "kubectl run",
  );
  const name = positional[0];
  if (!name) throw new CmdError("NAME is required for run\nSee 'kubectl run -h' for help and examples");
  if (!flags.image) throw new CmdError('required flag(s) "image" not set');
  if (flags.stdin || flags.tty || flags.rm) throw new CmdError("interactive pods (-i, -t, --rm) are not supported by kubectl-sim");
  if (!["Always", "OnFailure", "Never"].includes(flags.restart)) throw new CmdError(`invalid restart policy: ${flags.restart}`);
  const labels = flags.labels ? Object.fromEntries(flags.labels.split(",").map((kv) => kv.split("="))) : { run: name };
  const container = { image: flags.image, name, resources: {} };
  if (flags.port) container.ports = [{ containerPort: Number(flags.port) }];
  if (flags.env.length) container.env = flags.env.map((kv) => ({ name: kv.split("=")[0], value: kv.split("=").slice(1).join("=") }));
  if (dashArgs?.length) {
    if (flags.command) container.command = dashArgs;
    else container.args = dashArgs;
  }
  const obj = {
    apiVersion: "v1",
    kind: "Pod",
    metadata: { labels, name, ...(flags.namespace ? { namespace: flags.namespace } : {}) },
    spec: { containers: [container], dnsPolicy: "ClusterFirst", restartPolicy: flags.restart },
    status: {},
  };
  return createAndReport(state, flags, io, findType("pods"), obj);
}

// ---------------------------------------------------------------------------
// scale, set image, expose
// ---------------------------------------------------------------------------

function singleTarget(positional, verb) {
  const reqs = resourceArgs(positional);
  if (reqs.length !== 1 || !reqs[0].names || reqs[0].names.length !== 1) {
    throw new CmdError(`required resource not specified\nSee 'kubectl ${verb} -h' for help and examples`);
  }
  return { t: reqs[0].type, name: reqs[0].names[0] };
}

async function replaceObject(state, t, namespace, obj) {
  const c = state.cluster.api;
  const name = obj.metadata.name;
  if (t.kind === "Deployment") return c.appsv1.replaceNamespacedDeployment({ namespace, name, body: obj });
  if (t.kind === "ReplicaSet") return c.appsv1.replaceNamespacedReplicaSet({ namespace, name, body: obj });
  if (t.kind === "Service") return c.corev1.replaceNamespacedService({ namespace, name, body: obj });
  if (t.kind === "Pod") return c.corev1.replaceNamespacedPod({ namespace, name, body: obj });
  throw new CmdError(`cannot update ${t.resource}`);
}

// Read-modify-write with retry on conflict, as kubectl's patch helpers do.
async function updateWithRetry(state, t, namespace, name, mutate) {
  for (let attempt = 0; ; attempt++) {
    const obj = await readOrNotFound(state, t, namespace, name);
    const result = await mutate(obj);
    if (result === false) return obj;
    try {
      return await replaceObject(state, t, namespace, obj);
    } catch (e) {
      if (!isConflict(e) || attempt >= 5) throw e;
    }
  }
}

async function cmdScale(state, args, io) {
  const { flags, positional } = parseFlags(args, { ...NS_FLAGS, replicas: { type: "int", default: -1 }, "current-replicas": { type: "int", default: -1 } }, "kubectl scale");
  if (!args.some((a) => a === "--replicas" || a.startsWith("--replicas="))) throw new CmdError('required flag(s) "replicas" not set');
  if (flags.replicas < 0) throw new CmdError("The --replicas=COUNT flag is required, and COUNT must be greater than or equal to 0");
  const { t, name } = singleTarget(positional, "scale");
  // a kind without a scale subresource: the API server has nothing at that address
  // (k3s v1.34.1, 22 Dec 2026, for an Ingress, a Pod and a Service)
  if (t.kind !== "Deployment" && t.kind !== "ReplicaSet") {
    io.err("Error from server (NotFound): the server could not find the requested resource\n");
    return 1;
  }
  const namespace = ns(state, flags);
  // A missing object is kubectl's own error here, not the server's (k3s v1.34.1):
  // error: no objects passed to scale deployments.apps "nope" not found
  try {
    await t.read(state.cluster, namespace, name);
  } catch (e) {
    if (isNotFound(e)) throw new CmdError(`no objects passed to scale ${qualifiedResource(t)} "${name}" not found`);
    throw e;
  }
  await updateWithRetry(state, t, namespace, name, (obj) => {
    if (flags["current-replicas"] >= 0 && (obj.spec?.replicas ?? 1) !== flags["current-replicas"]) {
      throw new CmdError(`Expected replicas to be ${flags["current-replicas"]}, was ${obj.spec?.replicas ?? 1}`);
    }
    obj.spec.replicas = flags.replicas;
  });
  // from now on kubectl owns .spec.replicas: a chart that sets another number conflicts (src/helm.js)
  (state.scaled ??= new Set()).add(`${namespace}/${name}`);
  io.out(`${kindString(t)}/${name} scaled\n`);
  await letControllersReact();
  return 0;
}

async function cmdSet(state, args, io) {
  const [sub, ...rest] = args;
  if (sub === "resources") return cmdSetResources(state, rest, io);
  if (sub !== "image") throw new CmdError(`kubectl-sim supports "set image" and "set resources" only`);
  const { flags, positional } = parseFlags(rest, { ...NS_FLAGS }, "kubectl set image");
  const pairs = positional.filter((p) => p.includes("="));
  const targets = positional.filter((p) => !p.includes("="));
  if (pairs.length === 0) throw new CmdError("at least one image update is required");
  const { t, name } = singleTarget(targets, "set image");
  const namespace = ns(state, flags);
  await updateWithRetry(state, t, namespace, name, (obj) => {
    const spec = t.kind === "Pod" ? obj.spec : obj.spec?.template?.spec;
    for (const pair of pairs) {
      const eq = pair.indexOf("=");
      const cname = pair.slice(0, eq);
      const image = pair.slice(eq + 1);
      const targetsC = cname === "*" ? spec.containers : spec.containers.filter((c) => c.name === cname);
      if (targetsC.length === 0) throw new CmdError(`unable to find container named "${cname}"`);
      for (const c of targetsC) c.image = image;
    }
  });
  io.out(`${kindString(t)}/${name} image updated\n`);
  return 0;
}

// kubectl set resources TYPE NAME [-c container] --limits=cpu=200m,memory=128Mi --requests=...
// Every line it prints was captured on k3s v1.34.1, 20 Dec 2026. What is named is replaced, what
// is not named stays; nothing is printed when nothing changes; a change of the pod template is a
// rollout like any other.
async function cmdSetResources(state, rest, io) {
  const { flags, positional } = parseFlags(rest, { ...NS_FLAGS, limits: { type: "string" }, requests: { type: "string" }, containers: { short: "c", type: "string" } }, "kubectl set resources");
  const { t, name } = singleTarget(positional, "set resources");
  if (!flags.limits && !flags.requests) throw new CmdError("you must specify an update to requests or limits (in the form of --requests/--limits)");
  const parse = (text) => {
    const out = {};
    for (const pair of String(text ?? "").split(",").filter(Boolean)) {
      const eq = pair.indexOf("=");
      if (eq < 1) throw new CmdError(`Invalid argument syntax ${pair}, expected <resource>=<value>`);
      const bad = quantityError(pair.slice(eq + 1));
      if (bad) throw new CmdError(bad);
      out[pair.slice(0, eq)] = canonicalQuantity(pair.slice(eq + 1));
    }
    return out;
  };
  const limits = parse(flags.limits);
  const requests = parse(flags.requests);
  const namespace = ns(state, flags);
  const live = await readOrNotFound(state, t, namespace, name);
  const specOf = (obj) => (t.kind === "Pod" ? obj.spec : obj.spec?.template?.spec);
  const change = (obj) => {
    const wanted = flags.containers ?? "*";
    const targets = (specOf(obj)?.containers ?? []).filter((c) => wanted === "*" || c.name === wanted);
    if (targets.length === 0) throw new CmdError(`unable to find container named ${wanted}`);
    for (const c of targets) {
      c.resources ??= {};
      if (Object.keys(limits).length) c.resources.limits = { ...(c.resources.limits ?? {}), ...limits };
      if (Object.keys(requests).length) c.resources.requests = { ...(c.resources.requests ?? {}), ...requests };
    }
  };
  const next = structuredClone(live);
  change(next);
  if (canonicalJson(specOf(next)) === canonicalJson(specOf(live))) return 0;
  const group = t.apiVersion.includes("/") ? "." + t.apiVersion.split("/")[0] : "";
  // a running pod's resources cannot be changed this way; the API server also prints a diff of the two specs
  if (t.kind === "Pod") throw new CmdError(`failed to patch resources update to pod template Pod "${name}" is invalid: ${POD_UPDATE_FORBIDDEN}`);
  const invalid = validate(next);
  if (invalid) throw new CmdError(`failed to patch resources update to pod template ${t.kind}${group} "${name}" is invalid: ${invalid}`);
  await updateWithRetry(state, t, namespace, name, change);
  io.out(`${kindString(t)}/${name} resource requirements updated\n`);
  await letControllersReact();
  return 0;
}

// kubectl annotate TYPE NAME key=value … key- [--overwrite]
// Every line it prints was captured on k3s v1.34.1, 21 Dec 2026. An annotation that is already
// there with another value is refused without --overwrite; kubernetes.io/change-cause is the one
// exception kubectl makes ("can always be overwritten"). `key-` removes, and says "annotated"
// whether or not the key was there.
async function cmdAnnotate(state, args, io) {
  const { flags, positional } = parseFlags(args, { ...NS_FLAGS, overwrite: { type: "bool" } }, "kubectl annotate");
  const isPair = (a) => (a.includes("=") && !a.startsWith("=")) || a.endsWith("-");
  const resources = positional.filter((a) => !isPair(a));
  const pairs = positional.filter(isPair);
  if (resources.length < 1) throw new CmdError("one or more resources must be specified as <resource> <name> or <resource>/<name>");
  if (pairs.length < 1) throw new CmdError("at least one annotation update is required");
  const set = {};
  const remove = [];
  for (const p of pairs) {
    const eq = p.indexOf("=");
    if (eq > 0) set[p.slice(0, eq)] = p.slice(eq + 1);
    else remove.push(p.slice(0, -1));
  }
  const namespace = ns(state, flags);
  for (const r of resourceArgs(resources)) {
    if (!r.names) throw new CmdError("resource(s) were provided, but no name was specified");
    for (const name of r.names) {
      const live = await readOrNotFound(state, r.type, r.type.namespaced ? namespace : undefined, name);
      const have = live.metadata?.annotations ?? {};
      if (!flags.overwrite) {
        // several at once are named in the order of their keys
        const clash = Object.entries(set).filter(([k, v]) => k !== CHANGE_CAUSE && have[k] !== undefined && have[k] !== v).sort(([a], [b]) => (a < b ? -1 : 1));
        if (clash.length) throw new CmdError(`--overwrite is false but found the following declared annotation(s): ${clash.map(([k]) => `'${k}' already has a value (${have[k]})`).join("; ")}`);
      }
      await updateWithRetry(state, r.type, r.type.namespaced ? namespace : undefined, name, (obj) => {
        const ann = { ...(obj.metadata.annotations ?? {}), ...set };
        for (const k of remove) delete ann[k];
        obj.metadata.annotations = ann;
      });
      // The deployment controller copies a Deployment's annotations onto the ReplicaSet of its
      // current template within milliseconds (that is why `rollout history` shows a change-cause
      // written after the rollout). Webernetes's controller does the same, but only when the
      // cluster's clock moves; a second annotate in the same instant was not copied. Done here.
      if (r.type.kind === "Deployment" && Object.keys(set).length) {
        const d = await readOrNotFound(state, r.type, namespace, name);
        const { newRS } = newAndOld(state, d, await deploymentReplicaSets(state, d));
        const copy = Object.entries(set).filter(([k]) => ![LAST_APPLIED, REVISION, "deployment.kubernetes.io/revision-history", "deployment.kubernetes.io/desired-replicas", "deployment.kubernetes.io/max-replicas"].includes(k));
        if (newRS && copy.length) {
          await updateWithRetry(state, findType("replicasets"), namespace, newRS.metadata.name, (rs) => {
            rs.metadata.annotations = { ...(rs.metadata.annotations ?? {}), ...Object.fromEntries(copy) };
          });
        }
      }
      io.out(`${kindString(r.type)}/${name} annotated\n`);
    }
  }
  await letControllersReact();
  return 0;
}

// `kubectl top` reads the Metrics API, which is metrics-server, an add-on. A cluster without it
// (k3s started with --disable metrics-server, 20 Dec 2026) answers this; so does the simulator.
async function cmdTop() {
  throw new CmdError("Metrics API not available");
}

async function cmdExpose(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    {
      ...NS_FLAGS,
      port: { type: "string" },
      "target-port": { type: "string" },
      type: { type: "string" },
      name: { type: "string" },
      protocol: { type: "string" },
      selector: { type: "string" },
      "dry-run": { type: "string" },
      output: { short: "o", type: "string" },
    },
    "kubectl expose",
  );
  if (positional.length === 1 && !positional[0].includes("/")) {
    typeOrThrow(positional[0]);
    throw new CmdError("resource(s) were provided, but no name was specified");
  }
  const { t, name } = singleTarget(positional, "expose");
  const namespace = ns(state, flags);
  // --port is read as an integer before anything is looked up (strconv.Atoi's own words)
  for (const p of flags.port ? flags.port.split(",") : []) {
    if (!/^[+-]?\d+$/.test(p)) throw new CmdError(`strconv.Atoi: parsing "${p}": invalid syntax`);
  }
  const obj = await readOrNotFound(state, t, namespace, name);
  let selector;
  if (flags.selector) selector = Object.fromEntries(flags.selector.split(",").map((kv) => kv.split("=")));
  else if (t.kind === "Pod") {
    selector = obj.metadata.labels;
    if (!selector || Object.keys(selector).length === 0) throw new CmdError("couldn't retrieve selectors via --selector flag or introspection: the pod has no labels and cannot be exposed");
  } else if (t.kind === "Deployment" || t.kind === "ReplicaSet") {
    if ((obj.spec?.selector?.matchExpressions ?? []).length) throw new CmdError(`couldn't retrieve selectors via --selector flag or introspection: the ${t.kind} has a selector with matchExpressions which expose does not support`);
    selector = obj.spec?.selector?.matchLabels;
  } else if (t.kind === "Service") selector = obj.spec?.selector;
  else throw new CmdError(`cannot expose a ${t.kind}`);
  const template = t.kind === "Pod" ? obj.spec : obj.spec?.template?.spec;
  const containerPorts = (template?.containers ?? []).flatMap((c) => c.ports ?? []);
  const protocol = flags.protocol ?? "TCP";
  let ports;
  if (flags.port) {
    ports = flags.port.split(",").map((p, i, all) => ({ ...(all.length > 1 ? { name: `port-${i + 1}` } : {}), port: Number(p), protocol, targetPort: flags["target-port"] ? (/^\d+$/.test(flags["target-port"]) ? Number(flags["target-port"]) : flags["target-port"]) : Number(p) }));
  } else if (t.kind === "Service" && (obj.spec?.ports ?? []).length) {
    ports = obj.spec.ports.map((p) => ({ ...(p.name ? { name: p.name } : {}), port: p.port, protocol: p.protocol ?? "TCP", targetPort: p.targetPort ?? p.port }));
  } else if (containerPorts.length) {
    ports = containerPorts.map((p, i) => ({ ...(containerPorts.length > 1 ? { name: `port-${i + 1}` } : {}), port: p.containerPort, protocol: p.protocol ?? protocol, targetPort: flags["target-port"] ? Number(flags["target-port"]) : p.containerPort }));
  } else {
    throw new CmdError("couldn't find port via --port flag or introspection");
  }
  const svcName = flags.name ?? name;
  const svc = {
    apiVersion: "v1",
    kind: "Service",
    metadata: { ...(obj.metadata.labels ? { labels: { ...obj.metadata.labels } } : {}), name: svcName, ...(flags.namespace ? { namespace } : {}) },
    spec: { ports, selector: { ...selector }, ...(flags.type ? { type: flags.type } : {}) },
    status: { loadBalancer: {} },
  };
  if (flags["dry-run"] && flags["dry-run"] !== "none") {
    dryRunPrint(state, flags, io, findType("services"), svc);
    return 0;
  }
  // the API server's turn: defaults, then validation (an unknown --type is its error, not kubectl's)
  const desired = prepared(svc, findType("services"), namespace);
  const invalid = validate(desired);
  if (invalid) throw new InvalidError(`The Service "${svcName}" is invalid: ${invalid}`);
  try {
    await state.cluster.api.corev1.readNamespacedService({ namespace, name: svcName });
    throw new ServerError("AlreadyExists", `services "${svcName}" already exists`);
  } catch (e) {
    if (!isNotFound(e)) throw e;
  }
  await state.cluster.api.corev1.createNamespacedService({ namespace, body: desired });
  await letControllersReact();
  io.out(`service/${svcName} exposed\n`);
  return 0;
}

// ---------------------------------------------------------------------------
// delete
// ---------------------------------------------------------------------------

// Gone means: not found, or found with another uid. A controller may make an object of the
// same name at once (a Deployment remakes a deleted ReplicaSet as web-<same hash>); kubectl
// waits on the uid, so it returns then too.
async function waitGone(state, t, namespace, name, uid) {
  const deadline = now(state) + 120000;
  while (now(state) < deadline) {
    try {
      const o = await t.read(state.cluster, namespace, name);
      if (uid && o?.metadata?.uid && o.metadata.uid !== uid) return true;
    } catch (e) {
      if (isNotFound(e)) return true;
      throw e;
    }
    await state.tick(500);
  }
  return false;
}

async function cmdDelete(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    {
      ...NS_FLAGS,
      filename: { short: "f", type: "array" },
      selector: { short: "l", type: "string" },
      all: { type: "bool" },
      "all-namespaces": { short: "A", type: "bool" },
      wait: { type: "bool", default: true },
      force: { type: "bool" },
      "grace-period": { type: "int", default: -1 },
      "ignore-not-found": { type: "bool" },
      now: { type: "bool" },
    },
    "kubectl delete",
  );
  const namespace = ns(state, flags);
  const targets = [];
  let failed = false;
  if (flags.filename.length) {
    for (const doc of await readManifests(state, flags.filename)) {
      const c = checkObject(state, doc, flags);
      targets.push({ t: c.t, name: c.name, namespace: c.namespace, path: doc.path });
    }
  } else {
    const reqs = resourceArgs(positional);
    if (reqs.length === 0) throw new CmdError("You must provide one or more resources by argument or filename.\nExample resource specifications include:\n   '-f rsrc.yaml'\n   '--filename=rsrc.json'\n   '<resource> <name>'\n   '<resource>'");
    for (const r of reqs) {
      if (r.names) {
        for (const name of r.names) targets.push({ t: r.type, name, namespace: r.type.namespaced ? namespace : undefined });
        continue;
      }
      if (!flags.selector && !flags.all) throw new CmdError(`resource(s) were provided, but no name was specified`);
      const sel = flags.selector ? parseSelector(flags.selector) : [];
      const list = await listItems(state.cluster, r.type, r.type.namespaced && !flags["all-namespaces"] ? namespace : undefined);
      for (const o of list.filter((x) => matchesSelector(sel, x.metadata?.labels))) {
        targets.push({ t: r.type, name: o.metadata.name, namespace: o.metadata.namespace });
      }
    }
    if (targets.length === 0) {
      io.out("No resources found\n");
      return 0;
    }
  }
  const force = flags["grace-period"] === 0 || flags.now;
  if (force && !flags.force && flags["grace-period"] === 0) {
    throw new CmdError("--grace-period=0 must have --force specified");
  }
  if (flags.force && force) {
    io.err("Warning: Immediate deletion does not wait for confirmation that the running resource has been terminated. The resource may continue to run on the cluster indefinitely.\n");
  }
  const deleted = [];
  for (const { t, name, namespace: n, path } of targets) {
    try {
      const live = await t.read(state.cluster, n, name).catch(() => null);
      const uid = live?.metadata?.uid;
      await unstuck(state, t.del(state.cluster, n, name, live));
      if (uid && (t.kind === "Deployment" || t.kind === "ReplicaSet")) await cascade(state, n, uid);
      deleted.push({ t, name, namespace: n, uid });
      const op = flags.force && force ? "force deleted" : "deleted";
      io.out(`${kindString(t)} "${name}" ${op}${t.namespaced ? ` from ${n} namespace` : ""}\n`);
    } catch (e) {
      if (!isNotFound(e)) throw e;
      if (!flags["ignore-not-found"]) {
        io.err(`Error from server (NotFound): ${path ? `error when deleting "${path}": ` : ""}${qualifiedResource(t)} "${name}" not found\n`);
        failed = true;
      }
    }
  }
  if (flags.wait && !(flags.force && force)) {
    for (const d of deleted) await waitGone(state, d.t, d.namespace, d.name, d.uid);
  }
  await letControllersReact();
  return failed ? 1 : 0;
}

// kubectl deletes with propagationPolicy Background: on a real cluster the garbage collector
// removes a Deployment's ReplicaSets, and their pods start Terminating, within a second (k3s
// v1.34.1, 16 Dec 2026: `get rs` right after `delete deployment web` already said "No resources
// found"). Webernetes's collector runs on a resync timer instead, so the dependents are deleted
// here, the way the collector would: everything whose ownerReferences name the deleted uid.
async function cascade(state, namespace, uid) {
  for (const r of ["replicasets", "pods"]) {
    const t = findType(r);
    const items = await listItems(state.cluster, t, namespace);
    for (const o of items) {
      if (!(o.metadata?.ownerReferences ?? []).some((ref) => ref.uid === uid)) continue;
      const childUid = o.metadata.uid;
      await unstuck(
        state,
        t.del(state.cluster, namespace, o.metadata.name, o).catch((e) => {
          if (!isNotFound(e)) throw e;
        }),
      );
      if (r === "replicasets") await cascade(state, namespace, childUid);
    }
  }
}

// ---------------------------------------------------------------------------
// rollout
// ---------------------------------------------------------------------------

// DeploymentStatusViewer.Status (kubectl/pkg/polymorphichelpers/
// rollout_status.go). Webernetes does not bump metadata.generation, so
// "observed" means: a ReplicaSet with the current template exists; and the
// counts are summed from the ReplicaSets the way the deployment controller's
// calculateStatus does, so they are never staler than the ReplicaSets.
function rolloutStatus(d, sets) {
  const { newRS } = newAndOld(null, d, sets);
  const st = {
    ...(d.status ?? {}),
    replicas: sets.reduce((n, rs) => n + (rs.status?.replicas ?? 0), 0),
    updatedReplicas: newRS?.status?.replicas ?? 0,
    availableReplicas: sets.reduce((n, rs) => n + (rs.status?.availableReplicas ?? 0), 0),
  };
  if (newRS) {
    const progressing = (st.conditions ?? []).find((c) => c.type === "Progressing");
    // kubectl reads this condition only once the controller has observed the current spec
    // (generation), which Webernetes does not count. The condition names the ReplicaSet that
    // timed out; if that is not the ReplicaSet of the current template (a `rollout undo` a
    // moment ago), the verdict is about the previous spec and is not read (k3s v1.34.1, 21 Dec
    // 2026: `rollout status` right after the undo of a timed-out rollout said "successfully
    // rolled out").
    const stale = progressing?.message && newRS.metadata?.name && !progressing.message.includes(`"${newRS.metadata.name}"`);
    if (progressing?.reason === "ProgressDeadlineExceeded" && !stale) {
      return { error: `deployment "${d.metadata.name}" exceeded its progress deadline` };
    }
    const replicas = d.spec?.replicas ?? 1;
    const updated = st.updatedReplicas ?? 0;
    if (updated < replicas) return { msg: `Waiting for deployment "${d.metadata.name}" rollout to finish: ${updated} out of ${replicas} new replicas have been updated...\n` };
    if ((st.replicas ?? 0) > updated) return { msg: `Waiting for deployment "${d.metadata.name}" rollout to finish: ${(st.replicas ?? 0) - updated} old replicas are pending termination...\n` };
    if ((st.availableReplicas ?? 0) < updated) return { msg: `Waiting for deployment "${d.metadata.name}" rollout to finish: ${st.availableReplicas ?? 0} of ${updated} updated replicas are available...\n` };
    return { msg: `deployment "${d.metadata.name}" successfully rolled out\n`, done: true };
  }
  // A paused deployment makes no ReplicaSet for a changed template. A real one has observed the
  // change all the same, so kubectl counts: none of the pods is of the new kind (k3s, 21 Dec 2026).
  if (d.spec?.paused) return { msg: `Waiting for deployment "${d.metadata.name}" rollout to finish: 0 out of ${d.spec?.replicas ?? 1} new replicas have been updated...\n` };
  return { msg: "Waiting for deployment spec update to be observed...\n" };
}

function parseDuration(s) {
  if (!s) return 0;
  let total = 0;
  const re = /(\d+(?:\.\d+)?)(ms|s|m|h)/g;
  let m;
  let matched = "";
  while ((m = re.exec(s))) {
    matched += m[0];
    total += Number(m[1]) * { ms: 1, s: 1000, m: 60000, h: 3600000 }[m[2]];
  }
  if (matched !== s) {
    if (/^\d+$/.test(s)) return Number(s) * 1000;
    throw new CmdError(`invalid argument "${s}" for "--timeout" flag: time: invalid duration "${s}"`);
  }
  return total;
}

function printTemplate(template) {
  // DescribePodTemplate through the same describe code.
  const d = describeDeployment({ metadata: { name: "", namespace: "" }, spec: { template, strategy: { type: "x" } }, status: {} }, [], null, [], 0);
  const start = d.indexOf("Pod Template:");
  const end = d.indexOf("Events:");
  return d.slice(start, end);
}

// `kubectl rollout` with nothing after it: this text, and exit code 1 (k3s v1.34.1, 21 Dec 2026)
const ROLLOUT_HELP = "Manage the rollout of one or many resources.\n        \n Valid resource types include:\n\n  *  deployments\n  *  daemonsets\n  *  statefulsets\n\nExamples:\n  # Rollback to the previous deployment\n  kubectl rollout undo deployment/abc\n  \n  # Check the rollout status of a daemonset\n  kubectl rollout status daemonset/foo\n  \n  # Restart a deployment\n  kubectl rollout restart deployment/abc\n  \n  # Restart deployments with the 'app=nginx' label\n  kubectl rollout restart deployment --selector=app=nginx\n\nAvailable Commands:\n  history       View rollout history\n  pause         Mark the provided resource as paused\n  restart       Restart a resource\n  resume        Resume a paused resource\n  status        Show the status of the rollout\n  undo          Undo a previous rollout\n\nUsage:\n  kubectl rollout SUBCOMMAND [options]\n\nUse \"kubectl rollout <command> --help\" for more information about a given command.\nUse \"kubectl options\" for a list of global command-line options (applies to all commands).\n";

// Each subcommand knows its own flags and refuses the others: `rollout undo --revision=2` is
// "unknown flag: --revision" (the simulator rolled back until 21 Dec 2026).
const ROLLOUT_FLAGS = {
  status: { watch: { short: "w", type: "bool", default: true }, timeout: { type: "string" }, revision: { type: "int", default: 0 } },
  history: { revision: { type: "int", default: 0 } },
  undo: { "to-revision": { type: "int", default: 0 } },
};

async function cmdRollout(state, args, io) {
  const [sub, ...rest] = args;
  if (sub === undefined) {
    io.err(ROLLOUT_HELP);
    return 1;
  }
  const { flags, positional } = parseFlags(rest, { ...NS_FLAGS, ...(ROLLOUT_FLAGS[sub] ?? {}) }, `kubectl rollout ${sub}`);
  flags.revision ??= 0;
  flags["to-revision"] ??= 0;
  flags.watch ??= true;
  if (!["status", "history", "undo", "restart", "pause", "resume"].includes(sub)) {
    // kubectl names everything it was given (k3s v1.34.1, 21 Dec 2026)
    throw new CmdError(`unknown command "${args.join(" ")}"\nSee 'kubectl rollout -h' for help and examples`);
  }
  // `rollout restart|history|undo|pause|resume` with nothing after it ends without the usual
  // "See …" line (k3s v1.34.1, 20 and 21 Dec 2026)
  if (positional.length === 0) throw new CmdError("required resource not specified");
  // `rollout history deployment`: the history of every deployment, one after another
  if (sub === "history" && positional.length === 1 && !positional[0].includes("/")) {
    const type = typeOrThrow(positional[0]);
    if (type.kind === "Deployment") {
      const all = (await listItems(state.cluster, type, ns(state, flags))).sort((a, b) => a.metadata.name.localeCompare(b.metadata.name));
      // with no deployment at all it prints nothing, and that is not an error
      for (const d of all) await cmdRollout(state, [sub, `${positional[0]}/${d.metadata.name}`, ...rest.filter((a) => a !== positional[0])], io);
      return 0;
    }
  }
  const { t, name } = singleTarget(positional, `rollout ${sub}`);
  if (sub === "pause" || sub === "resume") {
    // the object is looked up before its kind is judged: `rollout pause pod nope` is NotFound
    const live = await readOrNotFound(state, t, ns(state, flags), name);
    if (t.kind !== "Deployment") throw new CmdError(`${t.resource} "${name}" ${sub === "pause" ? "pausing" : "resuming"} is not supported`);
    const paused = Boolean(live.spec?.paused);
    if (sub === "pause" && paused) throw new CmdError(`${qualifiedResource(t)} "${name}" is already paused`);
    if (sub === "resume" && !paused) throw new CmdError(`${qualifiedResource(t)} "${name}" is not paused`);
    await updateWithRetry(state, t, ns(state, flags), name, (obj) => {
      if (sub === "pause") obj.spec.paused = true;
      else delete obj.spec.paused;
    });
    io.out(`${kindString(t)}/${name} ${sub === "pause" ? "paused" : "resumed"}\n`);
    await letControllersReact();
    // resumed: the ReplicaSet for the template that was waiting is made at once (as after an undo)
    if (sub === "resume") {
      await untilControllers(async () => {
        const now = await readOrNotFound(state, t, ns(state, flags), name);
        return Boolean(newAndOld(state, now, await deploymentReplicaSets(state, now)).newRS);
      });
    }
    return 0;
  }
  if (t.kind !== "Deployment" && sub === "restart") throw new CmdError(`${t.resource} "${name}" restarting is not supported`);
  // the history viewer names the kind with its capital letter ("Pod": k3s v1.34.1, 21 Dec 2026)
  if (t.kind !== "Deployment" && sub === "history") throw new CmdError(`no history viewer has been implemented for "${t.kind}"`);
  if (t.kind !== "Deployment") throw new CmdError(`no ${sub === "status" ? "status viewer" : "rollbacker"} has been implemented for "${kindString(t)}"`);
  const namespace = ns(state, flags);
  let d = await readOrNotFound(state, t, namespace, name);

  if (sub === "status") {
    // --revision pins the status to one revision; any other than the current one is an error
    if (flags.revision > 0) {
      const running = Number(revisionShown(d, await deploymentReplicaSets(state, d)).metadata?.annotations?.[REVISION] ?? 0);
      if (running !== flags.revision) throw new CmdError(`desired revision (${flags.revision}) is different from the running revision (${running})`);
    }
    const timeout = parseDuration(flags.timeout);
    const deadline = now(state) + (timeout || state.maxWaitMs);
    let last = "";
    for (;;) {
      const s = rolloutStatus(d, await deploymentReplicaSets(state, d));
      if (s.error) throw new CmdError(s.error);
      if (s.msg !== last) {
        io.out(s.msg);
        last = s.msg;
      }
      if (s.done || !flags.watch) return 0;
      if (now(state) >= deadline) throw new CmdError("timed out waiting for the condition");
      await state.tick(1000);
      d = await readOrNotFound(state, t, namespace, name);
    }
  }

  const sets = await deploymentReplicaSets(state, d);
  const rev = (o) => Number(o.metadata?.annotations?.[REVISION] ?? NaN);

  if (sub === "history") {
    const byRev = new Map();
    for (const rs of sets) if (Number.isFinite(rev(rs))) byRev.set(rev(rs), rs);
    if (byRev.size === 0) {
      io.out(`${kindString(t)}/${name} \nNo rollout history found.\n`);
      return 0;
    }
    if (flags.revision > 0) {
      const rs = byRev.get(flags.revision);
      if (!rs) throw new CmdError("unable to find the specified revision");
      const tmpl = structuredClone(rs.spec.template);
      const cause = rs.metadata?.annotations?.[CHANGE_CAUSE];
      if (cause) tmpl.metadata.annotations = { ...(tmpl.metadata.annotations ?? {}), [CHANGE_CAUSE]: cause };
      io.out(`${kindString(t)}/${name} with revision #${flags.revision}\n${printTemplate(tmpl)}\n`);
      return 0;
    }
    const rows = [["REVISION", "CHANGE-CAUSE"]];
    for (const r of [...byRev.keys()].sort((a, b) => a - b)) rows.push([String(r), byRev.get(r).metadata?.annotations?.[CHANGE_CAUSE] || "<none>"]);
    const { TabWriter } = await import("./tabwriter.js");
    const tw = new TabWriter({ minwidth: 0, padding: 2 });
    for (const r of rows) tw.write(r.join("\t") + "\n");
    io.out(`${kindString(t)}/${name} \n${tw.toString()}\n`);
    return 0;
  }

  if (sub === "restart") {
    if (d.spec?.paused) throw new CmdError(`deployments.apps "${name}" can't restart paused deployment (run rollout resume first)`);
    await updateWithRetry(state, t, namespace, name, (obj) => {
      obj.spec.template.metadata = obj.spec.template.metadata ?? {};
      obj.spec.template.metadata.annotations = { ...(obj.spec.template.metadata.annotations ?? {}), "kubectl.kubernetes.io/restartedAt": rfc3339(now(state)) };
    });
    io.out(`${kindString(t)}/${name} restarted\n`);
    return 0;
  }

  // undo — client-side, as kubectl/pkg/polymorphichelpers/rollback.go
  const toRevision = flags["to-revision"];
  let target;
  if (toRevision !== 0) {
    target = sets.find((rs) => rev(rs) === toRevision);
    if (!target) throw new CmdError(`unable to find specified revision ${toRevision} in history`);
  } else {
    const ordered = sets.filter((rs) => Number.isFinite(rev(rs))).sort((a, b) => rev(b) - rev(a));
    target = ordered[1];
    if (!target) throw new CmdError(`no rollout history found for deployment "${name}"`);
  }
  if (d.spec?.paused) throw new CmdError("you cannot rollback a paused deployment; resume it first with 'kubectl rollout resume' and try again");
  if (rsMatchesTemplate(target, d)) {
    io.out(`${kindString(t)}/${name} skipped rollback (current template already matches revision ${rev(target)})\n`);
    return 0;
  }
  const tmpl = structuredClone(target.spec.template);
  if (tmpl.metadata?.labels) delete tmpl.metadata.labels["pod-template-hash"];
  const skip = new Set([LAST_APPLIED, REVISION, "deployment.kubernetes.io/revision-history", "deployment.kubernetes.io/desired-replicas", "deployment.kubernetes.io/max-replicas", "deprecated.deployment.rollback.to"]);
  await updateWithRetry(state, t, namespace, name, (obj) => {
    obj.spec.template = structuredClone(tmpl);
    const ann = {};
    for (const [k, v] of Object.entries(obj.metadata.annotations ?? {})) if (skip.has(k) || k.startsWith(SIM_PREFIX)) ann[k] = v;
    for (const [k, v] of Object.entries(target.metadata.annotations ?? {})) if (!skip.has(k)) ann[k] = v;
    obj.metadata.annotations = ann;
  });
  io.out(`${kindString(t)}/${name} rolled back\n`);
  // On a real cluster the deployment controller gives the ReplicaSet it goes back to the next
  // revision number within milliseconds: `rollout history` typed right after an undo already
  // reads 2, 3, 4 (k3s v1.34.1, 21 Dec 2026). Here the controller needs turns of the event loop,
  // not time, and with none between two commands the history still read 1, 2, 3.
  const next = Math.max(0, ...sets.map(rev).filter(Number.isFinite)) + 1;
  const rsType = findType("replicasets");
  await untilControllers(async () => rev(await rsType.read(state.cluster, namespace, target.metadata.name).catch(() => null) ?? {}) >= next);
  return 0;
}

// ---------------------------------------------------------------------------
// exec, api-resources, version, help
// ---------------------------------------------------------------------------

async function cmdExec(state, args, io) {
  const { flags, positional, dashArgs } = parseFlags(
    args,
    { ...NS_FLAGS, container: { short: "c", type: "string" }, stdin: { short: "i", type: "bool" }, tty: { short: "t", type: "bool" }, quiet: { short: "q", type: "bool" } },
    "kubectl exec",
  );
  if (!dashArgs || dashArgs.length === 0) throw new CmdError("you must specify at least one command for the container");
  if (positional.length === 0) throw new CmdError("expected 'exec (POD | TYPE/NAME) [-c CONTAINER] [flags] -- COMMAND [args...]'.\nPOD or TYPE/NAME is a required argument for the exec command");
  const namespace = ns(state, flags);
  const pod = await podForTarget(state, positional[0], namespace, { ...io, err() {} });
  // no node has taken the pod, so there is no kubelet to ask (k3s v1.34.1, 20 Dec 2026)
  if (!pod.spec?.nodeName) throw new ServerError("BadRequest", `pod ${pod.metadata.name} does not have a host assigned`);
  const cname = pickContainer(pod, flags.container, io);
  const cs = (pod.status?.containerStatuses ?? []).find((s) => s.name === cname);
  if (!cs?.state?.running) {
    throw new CmdError(`Internal error occurred: unable to upgrade connection: container not found ("${cname}")`);
  }
  let res;
  try {
    res = await state.cluster.exec(namespace, pod.metadata.name, cname, dashArgs);
  } catch (e) {
    const msg = String(e?.message ?? e);
    if (/not found|executable/i.test(msg)) {
      io.err(`error: Internal error occurred: Internal error occurred: error executing command in container: failed to exec in container: failed to start exec: OCI runtime exec failed: exec failed: unable to start container process: exec: "${dashArgs[0]}": executable file not found in $PATH: unknown\n`);
      return 1;
    }
    throw new CmdError(msg);
  }
  io.out(res.stdout ?? "");
  io.err(res.stderr ?? "");
  if (res.exitCode) {
    io.err(`command terminated with exit code ${res.exitCode}\n`);
    return res.exitCode;
  }
  return 0;
}

async function cmdApiResources(state, args, io) {
  parseFlags(args, {}, "kubectl api-resources");
  const rows = [["NAME", "SHORTNAMES", "APIVERSION", "NAMESPACED", "KIND"]];
  for (const t of [...TYPES].sort((a, b) => (a.resource < b.resource ? -1 : 1))) {
    rows.push([t.resource, t.short.join(","), t.apiVersion, String(t.namespaced), t.kind]);
  }
  io.out(kubectlTable(rows));
  return 0;
}

async function cmdVersion(state, args, io) {
  io.out(`Client Version: kubectl-sim ${VERSION}\nServer Version: webernetes 0.6.1 (simulated, in-process)\n`);
  return 0;
}

const HELP = `kubectl controls the Kubernetes cluster manager (kubectl-sim: a simulated cluster).

Basic Commands:
  create          Create a resource from a file or from stdin
  expose          Take a deployment, service or pod and expose it as a new Kubernetes service
  run             Run a particular image on the cluster
  set             Set specific features on objects (set image)
  get             Display one or many resources
  delete          Delete resources by file names, resource names, or label selector

Deploy Commands:
  rollout         Manage the rollout of a resource (status, history, undo, restart, pause, resume)
  scale           Set a new size for a deployment or replica set

Troubleshooting and Debugging Commands:
  describe        Show details of a specific resource or group of resources
  logs            Print the logs for a container in a pod
  exec            Execute a command in a container

Advanced Commands:
  apply           Apply a configuration to a resource by file name

Settings Commands:
  annotate        Update the annotations on a resource

Other Commands:
  api-resources   Print the supported API resources on the server
  version         Print the client and server version information
`;

async function cmdHelp(state, args, io) {
  io.out(HELP);
  return 0;
}

const COMMANDS = {
  get: cmdGet,
  describe: cmdDescribe,
  logs: cmdLogs,
  events: cmdEvents,
  apply: cmdApply,
  create: cmdCreate,
  run: cmdRun,
  scale: cmdScale,
  set: cmdSet,
  annotate: cmdAnnotate,
  top: cmdTop,
  expose: cmdExpose,
  delete: cmdDelete,
  rollout: cmdRollout,
  exec: cmdExec,
  "api-resources": cmdApiResources,
  version: cmdVersion,
  help: cmdHelp,
};

export const SUPPORTED_COMMANDS = Object.keys(COMMANDS);

// kubectl events [--for KIND/NAME] [--types=Normal,Warning] [-A]: the events of a namespace, oldest
// first by when each was last seen; the kind as the API writes it (Pod/web), and a repeated event
// as "40s (x3 over 60s)" (kubectl v1.34.1 on k3s, 26 Dec 2026).
async function cmdEvents(state, args, io) {
  const { flags, positional } = parseFlags(
    args,
    { ...NS_FLAGS, "all-namespaces": { short: "A", type: "bool" }, for: { type: "string" }, types: { type: "string" }, "no-headers": { type: "bool" } },
    "kubectl events",
  );
  if (positional.length) throw new UsageError(`unknown command "${positional[0]}" for "kubectl events"`);
  const allNs = Boolean(flags["all-namespaces"]);
  const namespace = ns(state, flags);
  const t = findType("events");
  let list = aggregateEvents(await listItems(state.cluster, t, allNs ? undefined : namespace));
  if (flags.for) {
    const m = /^([^/]+)\/(.+)$/.exec(flags.for);
    if (!m) throw new CmdError(`--for must be in resource/name form`);
    const ft = findType(m[1]);
    if (!ft) throw new CmdError(`the server doesn't have a resource type "${m[1]}"`);
    list = list.filter((e) => e.involvedObject?.kind === ft.kind && e.involvedObject?.name === m[2]);
  }
  if (flags.types) {
    const want = flags.types.split(",").map((x) => x.trim()).filter(Boolean);
    for (const w of want) if (!/^(normal|warning)$/i.test(w)) throw new CmdError(`valid --types are Normal or Warning`);
    const lower = want.map((w) => w.toLowerCase());
    list = list.filter((e) => lower.includes(String(e.type ?? "").toLowerCase()));
  }
  if (!list.length) {
    io.err(allNs ? "No events found.\n" : `No events found in ${namespace} namespace.\n`);
    return 0;
  }
  const at = (e) => Date.parse(e.lastTimestamp ?? e.firstTimestamp ?? e.eventTime ?? 0);
  list = [...list].sort((a, b) => Math.floor(at(a) / 1000) - Math.floor(at(b) / 1000));
  const nowMs = now(state);
  const rows = flags["no-headers"] ? [] : [[...(allNs ? ["NAMESPACE"] : []), "LAST SEEN", "TYPE", "REASON", "OBJECT", "MESSAGE"]];
  for (const e of list) {
    const io2 = e.involvedObject ?? {};
    const last = since(e.lastTimestamp ?? e.firstTimestamp, nowMs);
    const seen = (e.count || 1) > 1 ? `${last} (x${e.count} over ${since(e.firstTimestamp, nowMs)})` : last;
    rows.push([...(allNs ? [io2.namespace ?? e.metadata?.namespace ?? ""] : []), seen, e.type ?? "", e.reason ?? "", `${io2.kind ?? ""}/${io2.name ?? ""}`, String(e.message ?? "").trim()]);
  }
  io.out(kubectlTable(rows));
  return 0;
}

function templateMatchesLive(desired, live) {
  const want = desired?.spec?.template?.spec?.containers;
  const have = live?.spec?.template?.spec?.containers;
  if (!Array.isArray(want) || !Array.isArray(have)) return true;
  const pick = (c) => JSON.stringify([c?.name, c?.image, c?.command ?? null, c?.args ?? null, (c?.env ?? []).map((e) => [e.name, e.value ?? null])]);
  if (want.length !== have.length) return false;
  return want.every((c, i) => pick(c) === pick(have[i]));
}
