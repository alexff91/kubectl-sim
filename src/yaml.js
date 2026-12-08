// A small YAML reader and writer for Kubernetes manifests, with no
// dependencies.
//
// Reader: block mappings and sequences, plain/single/double-quoted scalars,
// literal and folded block scalars, one-line or multi-line flow collections,
// comments, multi-document streams. Scalars resolve as YAML 1.1 (yes/no/on/off
// are booleans), like sigs.k8s.io/yaml which kubectl uses. Anchors, aliases,
// tags and complex keys are rejected with an error rather than misread.
//
// Writer: the layout of go-yaml v2 as printed by `kubectl get -o yaml` —
// keys sorted (go-yaml's sorter), sequences not indented under their key,
// strings that would read as another type double-quoted, strings with YAML
// indicators single-quoted, multi-line strings as literal blocks, long plain
// strings folded at 80 columns.

export class YamlError extends Error {
  constructor(line, message) {
    super(`yaml: line ${line}: ${message}`);
    this.line = line;
  }
}

// ---------------------------------------------------------------------------
// Reader
// ---------------------------------------------------------------------------

export function parseAllDocuments(text) {
  const docs = [];
  let current = [];
  let startLine = 1;
  const raw = String(text).replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (/^---(\s|$)/.test(line)) {
      docs.push({ lines: current, startLine });
      current = [];
      startLine = i + 2;
      const rest = line.slice(3).trim();
      if (rest && !rest.startsWith("#")) current.push(rest);
      continue;
    }
    if (/^\.\.\.(\s|$)/.test(line)) continue;
    current.push(line);
  }
  docs.push({ lines: current, startLine });
  const out = [];
  for (const d of docs) {
    const value = parseDocument(d.lines);
    if (value !== null && value !== undefined) out.push(value);
  }
  return out;
}

export function parse(text) {
  const docs = parseAllDocuments(text);
  return docs.length === 0 ? null : docs[0];
}

function parseDocument(rawLines) {
  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const m = /^([ \t]*)(.*)$/.exec(raw);
    const lead = m[1];
    const content = m[2];
    if (content === "" || content.startsWith("#")) {
      lines.push({ no: i + 1, raw, blank: true });
      continue;
    }
    if (lead.includes("\t")) {
      throw new YamlError(i + 1, "found character that cannot start any token");
    }
    if (/^[%]/.test(content) && lead === "") continue; // directives
    lines.push({ no: i + 1, raw, indent: lead.length, content: content.replace(/\s+$/, "") });
  }
  const p = new Parser(lines);
  p.skipBlank();
  if (p.done()) return null;
  const value = p.parseNode(-1);
  p.skipBlank();
  if (!p.done()) {
    const l = p.peek();
    throw new YamlError(l.no, "did not find expected <document start>");
  }
  return value;
}

class Parser {
  constructor(lines) {
    this.lines = lines;
    this.i = 0;
  }

  done() {
    return this.i >= this.lines.length;
  }

  peek() {
    return this.lines[this.i];
  }

  skipBlank() {
    while (this.i < this.lines.length && this.lines[this.i].blank) this.i++;
  }

  // Parses the node that starts at the current line, which must be indented
  // more than `parentIndent`.
  parseNode(parentIndent) {
    this.skipBlank();
    if (this.done()) return null;
    const line = this.peek();
    if (line.indent <= parentIndent) return null;
    if (isSeqItem(line.content)) return this.parseSequence(line.indent);
    if (findMappingColon(line.content) >= 0) return this.parseMapping(line.indent);
    // A lone scalar or flow collection spanning one or more lines.
    this.i++;
    let text = line.content;
    if (/^[[{]/.test(text)) {
      text = this.collectFlow(text, line);
      return parseFlow(text, line.no);
    }
    while (!this.done()) {
      const next = this.peek();
      if (next.blank) {
        this.i++;
        continue;
      }
      if (next.indent <= parentIndent) break;
      text += " " + next.content;
      this.i++;
    }
    return parseScalar(text, line.no);
  }

  parseMapping(indent) {
    const obj = {};
    const seenAt = {};
    while (true) {
      this.skipBlank();
      if (this.done()) break;
      const line = this.peek();
      if (line.indent < indent) break;
      if (line.indent > indent) {
        throw new YamlError(line.no, "mapping values are not allowed in this context");
      }
      if (isSeqItem(line.content)) {
        throw new YamlError(line.no, "did not find expected key");
      }
      const colon = findMappingColon(line.content);
      if (colon < 0) {
        throw new YamlError(line.no, "could not find expected ':'");
      }
      const keyText = line.content.slice(0, colon).trim();
      const key = parseKey(keyText, line.no);
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        throw new YamlError(
          line.no,
          `mapping key ${JSON.stringify(key)} already defined at line ${seenAt[key]}`,
        );
      }
      seenAt[key] = line.no;
      const rest = stripComment(line.content.slice(colon + 1)).trim();
      this.i++;
      obj[key] = this.parseValueAfterIndicator(rest, line, indent, true);
    }
    return obj;
  }

  parseSequence(indent) {
    const arr = [];
    while (true) {
      this.skipBlank();
      if (this.done()) break;
      const line = this.peek();
      if (line.indent < indent) break;
      if (line.indent > indent) {
        throw new YamlError(line.no, "did not find expected '-' indicator");
      }
      if (!isSeqItem(line.content)) break;
      const after = line.content.slice(1);
      const spaces = after.length - after.trimStart().length;
      const rest = after.trimStart();
      if (rest === "" || rest.startsWith("#")) {
        this.i++;
        const value = this.parseNode(indent);
        arr.push(value);
        continue;
      }
      if (isSeqItem(rest) || findMappingColon(rest) >= 0) {
        // "- key: value" or "- - x": the item is a block node that starts
        // at the column of `rest`. Re-read this line with that indentation.
        line.indent = indent + 1 + spaces;
        line.content = rest;
        arr.push(this.parseNode(indent));
        continue;
      }
      this.i++;
      arr.push(this.parseValueAfterIndicator(stripComment(rest).trim(), line, indent, false));
    }
    return arr;
  }

  parseValueAfterIndicator(rest, line, indent, inMapping) {
    if (rest === "") {
      this.skipBlank();
      if (this.done()) return null;
      const next = this.peek();
      if (next.indent > indent) return this.parseNode(indent);
      // Kubernetes style: a sequence at the same indentation as its key.
      if (inMapping && next.indent === indent && isSeqItem(next.content)) {
        return this.parseSequence(indent);
      }
      return null;
    }
    if (/^[|>]/.test(rest)) return this.parseBlockScalar(rest, line, indent);
    if (/^[&*!]/.test(rest)) {
      throw new YamlError(line.no, "anchors, aliases and tags are not supported by this reader");
    }
    if (/^[[{]/.test(rest)) {
      const text = this.collectFlow(rest, line);
      return parseFlow(text, line.no);
    }
    // Quoted scalars may continue on the next lines.
    if ((rest.startsWith('"') || rest.startsWith("'")) && !closesQuote(rest)) {
      let text = rest;
      while (!this.done() && !closesQuote(text)) {
        const next = this.lines[this.i++];
        text += next.blank ? "\n" : " " + next.content;
      }
      return parseScalar(text, line.no);
    }
    // Plain scalars may continue on more-indented lines.
    let text = rest;
    while (!this.done()) {
      const next = this.peek();
      if (next.blank) break;
      if (next.indent <= indent) break;
      if (findMappingColon(next.content) >= 0 || isSeqItem(next.content)) {
        throw new YamlError(next.no, "mapping values are not allowed in this context");
      }
      text += " " + stripComment(next.content).trim();
      this.i++;
    }
    if (findMappingColon(text) >= 0 && !/^["']/.test(text)) {
      throw new YamlError(line.no, "mapping values are not allowed in this context");
    }
    return parseScalar(text, line.no);
  }

  collectFlow(text, line) {
    let depth = flowDepth(text);
    while (depth > 0 && !this.done()) {
      const next = this.lines[this.i++];
      if (next.blank) continue;
      text += " " + stripComment(next.content).trim();
      depth = flowDepth(text);
    }
    if (depth > 0) throw new YamlError(line.no, "did not find expected ',' or ']'");
    return text;
  }

  parseBlockScalar(header, line, indent) {
    const m = /^([|>])([+-]?)(\d?)([+-]?)\s*(#.*)?$/.exec(header);
    if (!m) throw new YamlError(line.no, "did not find expected comment or line break");
    const style = m[1];
    const chomp = m[2] || m[4] || "";
    const explicit = m[3] ? Number(m[3]) : 0;
    const body = [];
    let contentIndent = explicit ? indent + explicit : -1;
    while (!this.done()) {
      const next = this.peek();
      const rawIndent = next.raw.length - next.raw.trimStart().length;
      if (next.raw.trim() === "") {
        body.push("");
        this.i++;
        continue;
      }
      if (contentIndent < 0) {
        if (rawIndent <= indent) break;
        contentIndent = rawIndent;
      }
      if (rawIndent < contentIndent) break;
      body.push(next.raw.slice(contentIndent));
      this.i++;
    }
    // Trailing blank lines belong to chomping, not content.
    let trailing = 0;
    while (body.length > 0 && body[body.length - 1] === "") {
      body.pop();
      trailing++;
    }
    let text;
    if (style === "|") {
      text = body.join("\n");
    } else {
      text = "";
      for (let k = 0; k < body.length; k++) {
        const cur = body[k];
        if (k === 0) {
          text = cur;
          continue;
        }
        const prev = body[k - 1];
        if (cur === "") text += "\n";
        else if (prev === "") text += cur;
        else if (/^\s/.test(cur) || /^\s/.test(prev)) text += "\n" + cur;
        else text += " " + cur;
      }
    }
    if (body.length === 0) return chomp === "+" ? "\n".repeat(trailing) : "";
    if (chomp === "-") return text;
    if (chomp === "+") return text + "\n" + "\n".repeat(trailing);
    return text + "\n";
  }
}

function isSeqItem(content) {
  return content === "-" || content.startsWith("- ");
}

// Index of the ':' that makes this line a mapping entry, or -1.
function findMappingColon(content) {
  if (/^[[{]/.test(content)) return -1;
  let i = 0;
  if (content[0] === '"' || content[0] === "'") {
    const q = content[0];
    i = 1;
    while (i < content.length) {
      if (q === '"' && content[i] === "\\") {
        i += 2;
        continue;
      }
      if (content[i] === q) {
        if (q === "'" && content[i + 1] === "'") {
          i += 2;
          continue;
        }
        break;
      }
      i++;
    }
    i++;
    const after = content.slice(i);
    const m = /^\s*:(\s|$)/.exec(after);
    return m ? i + after.indexOf(":") : -1;
  }
  for (; i < content.length; i++) {
    if (content[i] === "#" && i > 0 && /\s/.test(content[i - 1])) return -1;
    if (content[i] === ":" && (i + 1 === content.length || /\s/.test(content[i + 1]))) return i;
  }
  return -1;
}

function parseKey(text, no) {
  if (text === "") throw new YamlError(no, "empty keys are not supported");
  if (text.startsWith("? ")) throw new YamlError(no, "complex keys are not supported");
  // Keys stay text: Kubernetes objects only have string keys.
  if (text.startsWith('"') || text.startsWith("'")) return String(parseScalar(text, no));
  return text;
}

function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (q === '"' && c === "\\") {
        i++;
        continue;
      }
      if (c === q) q = null;
      continue;
    }
    if ((c === '"' || c === "'") && (i === 0 || /[\s[{,:]/.test(s[i - 1]))) {
      q = c;
      continue;
    }
    if (c === "#" && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i);
  }
  return s;
}

function closesQuote(text) {
  const q = text[0];
  for (let i = 1; i < text.length; i++) {
    if (q === '"' && text[i] === "\\") {
      i++;
      continue;
    }
    if (text[i] === q) {
      if (q === "'" && text[i + 1] === "'") {
        i++;
        continue;
      }
      return true;
    }
  }
  return false;
}

function flowDepth(text) {
  let depth = 0;
  let q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (q === '"' && c === "\\") i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") q = c;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
  }
  return depth;
}

function parseFlow(text, no) {
  let i = 0;
  const ws = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
  };
  const value = () => {
    ws();
    if (text[i] === "[") {
      i++;
      const arr = [];
      ws();
      if (text[i] === "]") {
        i++;
        return arr;
      }
      while (i < text.length) {
        arr.push(value());
        ws();
        if (text[i] === ",") {
          i++;
          ws();
          if (text[i] === "]") {
            i++;
            return arr;
          }
          continue;
        }
        if (text[i] === "]") {
          i++;
          return arr;
        }
        throw new YamlError(no, "did not find expected ',' or ']'");
      }
      throw new YamlError(no, "did not find expected ',' or ']'");
    }
    if (text[i] === "{") {
      i++;
      const obj = {};
      ws();
      if (text[i] === "}") {
        i++;
        return obj;
      }
      while (i < text.length) {
        ws();
        const keyStart = i;
        scalarToken(true);
        const rawKey = text.slice(keyStart, i).trim();
        const key = /^["']/.test(rawKey) ? parseScalar(rawKey, no) : rawKey;
        ws();
        let v = null;
        if (text[i] === ":") {
          i++;
          v = value();
        }
        obj[key === null ? "null" : String(key)] = v;
        ws();
        if (text[i] === ",") {
          i++;
          ws();
          if (text[i] === "}") {
            i++;
            return obj;
          }
          continue;
        }
        if (text[i] === "}") {
          i++;
          return obj;
        }
        throw new YamlError(no, "did not find expected ',' or '}'");
      }
      throw new YamlError(no, "did not find expected ',' or '}'");
    }
    return scalarToken(false);
  };
  const scalarToken = (isKey) => {
    ws();
    const start = i;
    if (text[i] === '"' || text[i] === "'") {
      const q = text[i++];
      while (i < text.length) {
        if (q === '"' && text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === q) {
          if (q === "'" && text[i + 1] === "'") {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      return parseScalar(text.slice(start, i), no);
    }
    while (i < text.length) {
      const c = text[i];
      if (c === "," || c === "]" || c === "}") break;
      if (c === ":" && (isKey || /\s/.test(text[i + 1] ?? " ")) && (text[i + 1] === undefined || /[\s,\]}]/.test(text[i + 1]))) break;
      i++;
    }
    return parseScalar(text.slice(start, i).trim(), no);
  };
  const v = value();
  ws();
  if (i < text.length) throw new YamlError(no, "did not find expected <document start>");
  return v;
}

export function parseScalar(text, no = 0) {
  const t = text.trim();
  if (t.startsWith('"')) {
    if (!t.endsWith('"') || t.length < 2) throw new YamlError(no, "found unexpected end of stream");
    return unescapeDouble(t.slice(1, -1), no);
  }
  if (t.startsWith("'")) {
    if (!t.endsWith("'") || t.length < 2) throw new YamlError(no, "found unexpected end of stream");
    return t.slice(1, -1).replace(/''/g, "'");
  }
  return resolvePlain(t);
}

function unescapeDouble(s, no) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = s[++i];
    const map = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "/": "/", "0": "\0", " ": " ", e: "\x1b", a: "\x07", b: "\b", f: "\f", v: "\v" };
    if (n in map) out += map[n];
    else if (n === "x") {
      out += String.fromCharCode(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (n === "u") {
      out += String.fromCharCode(parseInt(s.slice(i + 1, i + 5), 16));
      i += 4;
    } else if (n === "U") {
      out += String.fromCodePoint(parseInt(s.slice(i + 1, i + 9), 16));
      i += 8;
    } else throw new YamlError(no, "found unknown escape character while parsing a quoted scalar");
  }
  return out;
}

const BOOL_TRUE = new Set(["y", "Y", "yes", "Yes", "YES", "on", "On", "ON", "true", "True", "TRUE"]);
const BOOL_FALSE = new Set(["n", "N", "no", "No", "NO", "off", "Off", "OFF", "false", "False", "FALSE"]);

// YAML 1.1 resolution as in go-yaml v2 (resolve.go).
function resolvePlain(t) {
  if (t === "" || t === "~" || t === "null" || t === "Null" || t === "NULL") return null;
  if (BOOL_TRUE.has(t)) return true;
  if (BOOL_FALSE.has(t)) return false;
  if (/^[-+]?(0|[1-9][0-9_]*)$/.test(t)) {
    const n = Number(t.replace(/_/g, ""));
    if (Number.isSafeInteger(n)) return n;
  }
  if (/^0x[0-9a-fA-F_]+$/.test(t)) return parseInt(t.slice(2).replace(/_/g, ""), 16);
  if (/^0o?[0-7_]+$/.test(t) && t.length > 1) return parseInt(t.replace(/^0o?/, "").replace(/_/g, ""), 8);
  if (/^[-+]?(\.[0-9]+|[0-9][0-9_]*(\.[0-9_]*)?)([eE][-+]?[0-9]+)?$/.test(t)) return Number(t.replace(/_/g, ""));
  if (/^[-+]?\.(inf|Inf|INF)$/.test(t)) return t.startsWith("-") ? -Infinity : Infinity;
  if (/^\.(nan|NaN|NAN)$/.test(t)) return NaN;
  return t;
}

// ---------------------------------------------------------------------------
// Writer
// ---------------------------------------------------------------------------

const WIDTH = 80;

export function stringify(value) {
  const out = [];
  emitNode(value, 0, out, null);
  return out.join("");
}

function emitNode(value, indent, out, context) {
  if (isMap(value)) {
    const keys = sortKeys(Object.keys(value).filter((k) => value[k] !== undefined));
    if (keys.length === 0) {
      out.push(context === "root" || context === null ? "{}\n" : " {}\n");
      return;
    }
    if (context === "key") out.push("\n");
    keys.forEach((k, idx) => {
      const pad = context === "seq" && idx === 0 ? "" : " ".repeat(indent);
      const key = formatKey(k);
      out.push(pad + key + ":");
      emitValue(value[k], indent, out, indent + key.length + 2);
    });
    return;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      out.push(context === null ? "[]\n" : " []\n");
      return;
    }
    if (context === "key") out.push("\n");
    value.forEach((item, idx) => {
      const pad = context === "seq" && idx === 0 ? "" : " ".repeat(indent);
      out.push(pad + "-");
      if (isMap(item) && Object.keys(item).some((k) => item[k] !== undefined)) {
        out.push(" ");
        emitNode(item, indent + 2, out, "seq");
      } else if (Array.isArray(item) && item.length > 0) {
        out.push(" ");
        emitNode(item, indent + 2, out, "seq");
      } else {
        emitScalarAfter(item, indent + 2, out, indent + 2);
      }
    });
    return;
  }
  out.push(formatScalar(value, indent, indent) + "\n");
}

function emitValue(v, indent, out, column) {
  if (isMap(v)) {
    if (Object.keys(v).filter((k) => v[k] !== undefined).length === 0) {
      out.push(" {}\n");
      return;
    }
    emitNode(v, indent + 2, out, "key");
    return;
  }
  if (Array.isArray(v)) {
    if (v.length === 0) {
      out.push(" []\n");
      return;
    }
    // go-yaml v2 does not indent a sequence under its mapping key.
    emitNode(v, indent, out, "key");
    return;
  }
  emitScalarAfter(v, indent + 2, out, column);
}

function emitScalarAfter(v, contIndent, out, column) {
  if (isMap(v)) {
    out.push(" {}\n");
    return;
  }
  if (Array.isArray(v)) {
    out.push(" []\n");
    return;
  }
  if (typeof v === "string" && v.includes("\n") && !/[\x00-\x08\x0b-\x1f]/.test(v)) {
    out.push(" " + literalBlock(v, contIndent));
    return;
  }
  out.push(" " + formatScalar(v, contIndent, column) + "\n");
}

function literalBlock(s, indent) {
  let chomp = "";
  if (!s.endsWith("\n")) chomp = "-";
  else if (s.endsWith("\n\n")) chomp = "+";
  const body = s.endsWith("\n") ? s.slice(0, -1) : s;
  const lead = /^\s/.test(body) ? "2" : "";
  const pad = " ".repeat(indent);
  const lines = body.split("\n").map((l) => (l === "" ? "" : pad + l));
  return `|${lead}${chomp}\n` + lines.join("\n") + "\n";
}

function formatKey(k) {
  const s = String(k);
  return formatScalar(s, 0, 0, true);
}

function formatScalar(v, contIndent, column, isKey = false) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (Number.isNaN(v)) return ".nan";
    if (v === Infinity) return ".inf";
    if (v === -Infinity) return "-.inf";
    return String(v);
  }
  if (v instanceof Date) return '"' + v.toISOString().replace(/\.\d{3}Z$/, "Z") + '"';
  const s = String(v);
  if (resolvesToNonString(s)) return doubleQuote(s);
  if (!plainAllowed(s)) {
    if (/[\x00-\x08\x0b-\x1f\x7f]/.test(s)) return doubleQuote(s);
    return "'" + s.replace(/'/g, "''") + "'";
  }
  if (isKey) return s;
  return foldPlain(s, contIndent, column);
}

function foldPlain(s, contIndent, startColumn) {
  // libyaml breaks a plain scalar at a single space once the column is past
  // the best width (80).
  if (s.length + startColumn <= WIDTH) return s;
  let out = "";
  let column = startColumn;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === " " && column > WIDTH && s[i + 1] !== " " && s[i - 1] !== " ") {
      out += "\n" + " ".repeat(contIndent);
      column = contIndent;
      continue;
    }
    out += c;
    column++;
  }
  return out;
}

function doubleQuote(s) {
  let out = '"';
  for (const ch of s) {
    const code = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\r") out += "\\r";
    else if (code < 0x20 || code === 0x7f) out += "\\x" + code.toString(16).padStart(2, "0").toUpperCase();
    else out += ch;
  }
  return out + '"';
}

function resolvesToNonString(s) {
  if (s === "") return true;
  const r = resolvePlain(s);
  if (typeof r !== "string") return true;
  // go-yaml v2 resolves timestamps too; kubectl prints them quoted.
  if (/^\d{4}-\d{1,2}-\d{1,2}([Tt ]|$)/.test(s)) return true;
  // base-60 floats (YAML 1.1), e.g. 1:20
  if (/^[-+]?[0-9][0-9_]*(:[0-5]?[0-9])+(\.[0-9_]*)?$/.test(s)) return true;
  return false;
}

function plainAllowed(s) {
  if (s.length === 0) return false;
  if (/^\s|\s$/.test(s)) return false;
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(s)) {
    // "-" "?" ":" may start a plain scalar when followed by a non-space
    if (!(/^[-?:]/.test(s) && s.length > 1 && !/\s/.test(s[1]))) return false;
  }
  if (s === "-" || s === "?" || s === ":") return false;
  if (/: |:$| #/.test(s)) return false;
  if (/[\n\r\t\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)) return false;
  return true;
}

function isMap(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
}

// go-yaml v2 sorter.go keyList.Less, for string keys.
export function yamlKeyLess(a, b) {
  const ar = [...a];
  const br = [...b];
  for (let i = 0; i < ar.length && i < br.length; i++) {
    if (ar[i] === br[i]) continue;
    const al = isLetter(ar[i]);
    const bl = isLetter(br[i]);
    if (al && bl) return ar[i] < br[i];
    if (al || bl) return bl;
    let an = 0;
    let bn = 0;
    if (ar[i] === "0" || br[i] === "0") {
      for (let j = i - 1; j >= 0 && isDigit(ar[j]); j--) {
        if (ar[j] !== "0") {
          an = 1;
          bn = 1;
          break;
        }
      }
    }
    let ai = i;
    let bi = i;
    for (; ai < ar.length && isDigit(ar[ai]); ai++) an = an * 10 + Number(ar[ai]);
    for (; bi < br.length && isDigit(br[bi]); bi++) bn = bn * 10 + Number(br[bi]);
    if (an !== bn) return an < bn;
    if (ai !== bi) return ai < bi;
    return ar[i] < br[i];
  }
  return ar.length < br.length;
}

function sortKeys(keys) {
  return [...keys].sort((x, y) => (x === y ? 0 : yamlKeyLess(x, y) ? -1 : 1));
}

function isLetter(c) {
  return /\p{L}/u.test(c);
}

function isDigit(c) {
  return c >= "0" && c <= "9";
}
