// Label selectors as kubectl -l accepts them (k8s.io/apimachinery/pkg/labels):
// a=b, a==b, a!=b, a in (x,y), a notin (x), a, !a — comma-separated, ANDed.

export function parseSelector(text) {
  const reqs = [];
  const s = String(text ?? "").trim();
  if (s === "") return reqs;
  const parts = [];
  let depth = 0;
  let cur = "";
  for (const c of s) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);
  for (const raw of parts) {
    const p = raw.trim();
    let m;
    if ((m = /^([^\s!=]+)\s+(in|notin)\s+\(([^)]*)\)$/.exec(p))) {
      reqs.push({ key: m[1], op: m[2], values: m[3].split(",").map((v) => v.trim()).filter(Boolean) });
    } else if ((m = /^([^\s!=]+)\s*(==|=|!=)\s*([^\s,]*)$/.exec(p))) {
      reqs.push({ key: m[1], op: m[2] === "!=" ? "!=" : "=", values: [m[3]] });
    } else if ((m = /^!\s*([^\s!=]+)$/.exec(p))) {
      reqs.push({ key: m[1], op: "!exists", values: [] });
    } else if ((m = /^([^\s!=()]+)$/.exec(p))) {
      reqs.push({ key: m[1], op: "exists", values: [] });
    } else {
      throw new Error(`unable to parse requirement: ${p}`);
    }
  }
  return reqs;
}

export function matchesSelector(reqs, labels = {}) {
  labels = labels ?? {};
  for (const r of reqs) {
    const has = Object.prototype.hasOwnProperty.call(labels, r.key);
    const v = labels[r.key];
    switch (r.op) {
      case "=":
        if (!has || v !== r.values[0]) return false;
        break;
      case "!=":
        if (has && v === r.values[0]) return false;
        break;
      case "in":
        if (!has || !r.values.includes(v)) return false;
        break;
      case "notin":
        if (has && r.values.includes(v)) return false;
        break;
      case "exists":
        if (!has) return false;
        break;
      case "!exists":
        if (has) return false;
        break;
    }
  }
  return true;
}

// labels.FormatLabels: sorted k=v joined by ",", "<none>" when empty.
export function formatLabels(labels) {
  const keys = Object.keys(labels ?? {}).sort();
  if (keys.length === 0) return "<none>";
  return keys.map((k) => `${k}=${labels[k]}`).join(",");
}

// metav1.FormatLabelSelector / LabelSelectorAsSelector(...).String()
export function formatLabelSelector(sel) {
  if (!sel) return "<none>";
  const parts = [];
  const ml = sel.matchLabels ?? {};
  const reqs = [];
  for (const k of Object.keys(ml)) reqs.push({ key: k, text: `${k}=${ml[k]}` });
  for (const e of sel.matchExpressions ?? []) {
    const op = String(e.operator ?? "");
    const vals = [...(e.values ?? [])].sort();
    let text;
    if (op === "In") text = `${e.key} in (${vals.join(",")})`;
    else if (op === "NotIn") text = `${e.key} notin (${vals.join(",")})`;
    else if (op === "Exists") text = e.key;
    else if (op === "DoesNotExist") text = `!${e.key}`;
    else text = `${e.key} ${op}`;
    reqs.push({ key: e.key, text });
  }
  reqs.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  for (const r of reqs) parts.push(r.text);
  if (parts.length === 0) return "<none>";
  return parts.join(",");
}
