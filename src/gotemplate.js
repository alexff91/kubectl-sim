// A small part of Go's text/template, as Helm uses it in a chart's templates.
//
// What is here: text and actions, `{{-` and `-}}` trimming, comments, fields (`.Values.a.b`,
// `.Release.Name`, `.`), string, number and boolean literals, pipelines with `|`, parentheses,
// `if` / `else if` / `else` / `end`, `with`, and the functions in FUNCS below (Go's own and a
// few of Sprig's: quote, default, upper, lower, trim, …). What is not: `range`, `define`,
// `template`, `include`, variables (`$x := …`) — each is refused with a message that says so.
//
// Values print as Go's fmt %v prints them: a number from values.yaml is a float64 ("3",
// "1.5", "1e+06"), a number given with --set is an int64, a map is "map[a:1 b:2]". A missing
// value prints nothing (Helm's "missingkey=zero", with "<no value>" removed).

export class TemplateError extends Error {
  constructor(message, kind = "parse") {
    super(message);
    this.kind = kind; // "parse" | "exec"
  }
}

const SPACE = /[ \t\r\n]/;

// ---------- lexing: text and actions ----------

function splitActions(src, name) {
  const parts = [];
  let i = 0;
  let line = 1;
  const lineAt = (pos) => {
    let n = 1;
    for (let k = 0; k < pos; k++) if (src[k] === "\n") n++;
    return n;
  };
  while (i < src.length) {
    const open = src.indexOf("{{", i);
    if (open < 0) {
      parts.push({ t: "text", v: src.slice(i) });
      break;
    }
    let text = src.slice(i, open);
    let p = open + 2;
    const trimLeft = src[p] === "-" && SPACE.test(src[p + 1] ?? "");
    if (trimLeft) {
      text = text.replace(/[ \t\r\n]+$/, "");
      p += 2;
    }
    if (text) parts.push({ t: "text", v: text });
    line = lineAt(open);
    // comment
    const rest = src.slice(p).replace(/^[ \t\r\n]*/, "");
    if (rest.startsWith("/*")) {
      const end = src.indexOf("*/", p);
      if (end < 0) throw new TemplateError(`template: ${name}:${line}: unclosed comment`);
      let q = end + 2;
      q = q + (src.slice(q).match(/^[ \t\r\n]*/)[0].length);
      let trimRight = false;
      if (src.startsWith("-}}", q) || src.startsWith("- }}", q)) {
        trimRight = true;
        q = src.indexOf("}}", q);
      }
      if (!src.startsWith("}}", q)) throw new TemplateError(`template: ${name}:${line}: comment ends before closing delimiter`);
      i = q + 2;
      if (trimRight) while (i < src.length && SPACE.test(src[i])) i++;
      continue;
    }
    // the action's body: up to "}}", strings skipped
    let q = p;
    let body = null;
    while (q < src.length) {
      const c = src[q];
      if (c === '"') {
        q++;
        while (q < src.length && src[q] !== '"') {
          if (src[q] === "\\") q++;
          if (src[q] === "\n") throw new TemplateError(`template: ${name}:${lineAt(q)}: unterminated quoted string`);
          q++;
        }
        q++;
        continue;
      }
      if (c === "`") {
        const e = src.indexOf("`", q + 1);
        if (e < 0) throw new TemplateError(`template: ${name}:${line}: unterminated raw quoted string`);
        q = e + 1;
        continue;
      }
      if (c === "}" && src[q + 1] === "}") {
        body = src.slice(p, q);
        break;
      }
      if (c === "}") {
        // a single brace inside an action: Go's lexer stops at it
        throw new TemplateError(`template: ${name}:${lineAt(q)}: unexpected "}" in operand`);
      }
      q++;
    }
    if (body === null) throw new TemplateError(`template: ${name}:${line}: unclosed action`);
    let trimRight = false;
    if (/[ \t\r\n]-$/.test(body)) {
      trimRight = true;
      body = body.slice(0, -1);
    }
    parts.push({ t: "action", v: body.trim(), line });
    i = q + 2;
    if (trimRight) while (i < src.length && SPACE.test(src[i])) i++;
  }
  return parts;
}

// ---------- lexing inside an action ----------

function tokens(body, name, line) {
  const out = [];
  let i = 0;
  while (i < body.length) {
    const c = body[i];
    if (SPACE.test(c)) {
      i++;
      continue;
    }
    if (c === "|" || c === "(" || c === ")") {
      out.push({ t: c });
      i++;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let s = "";
      while (j < body.length && body[j] !== '"') {
        if (body[j] === "\\") {
          const n = body[j + 1];
          s += n === "n" ? "\n" : n === "t" ? "\t" : n;
          j += 2;
        } else s += body[j++];
      }
      out.push({ t: "str", v: s });
      i = j + 1;
      continue;
    }
    if (c === "`") {
      const e = body.indexOf("`", i + 1);
      out.push({ t: "str", v: body.slice(i + 1, e) });
      i = e + 1;
      continue;
    }
    if (c === "$") throw new TemplateError(`template: ${name}:${line}: variables ($) are not part of kubectl-sim's helm`);
    if (c === ".") {
      const m = /^(\.[A-Za-z_][A-Za-z0-9_]*)+|^\./.exec(body.slice(i));
      const text = m[0];
      out.push({ t: "field", v: text === "." ? [] : text.slice(1).split(".") });
      i += text.length;
      continue;
    }
    if (/[0-9-]/.test(c)) {
      const m = /^-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?/.exec(body.slice(i));
      if (m) {
        out.push({ t: "num", v: Number(m[0]), int: !m[1] && !m[2] });
        i += m[0].length;
        continue;
      }
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(body.slice(i));
      const w = m[0];
      if (w === "true" || w === "false") out.push({ t: "bool", v: w === "true" });
      else if (w === "nil") out.push({ t: "nil" });
      else out.push({ t: "ident", v: w });
      i += w.length;
      // a field after a call result: (x).Name — not supported
      continue;
    }
    throw new TemplateError(`template: ${name}:${line}: unexpected "${c}" in command`);
  }
  return out;
}

// ---------- parsing ----------

const KEYWORDS = new Set(["if", "else", "end", "with", "range", "define", "template", "block", "break", "continue"]);

function parsePipeline(toks, name, line) {
  let pos = 0;
  const peek = () => toks[pos];
  function operand() {
    const t = toks[pos];
    if (!t) return null;
    if (t.t === "(") {
      pos++;
      const inner = pipeline(")");
      if (toks[pos]?.t !== ")") throw new TemplateError(`template: ${name}:${line}: unclosed left paren`);
      pos++;
      return { t: "sub", p: inner };
    }
    if (t.t === ")" || t.t === "|") return null;
    pos++;
    return t;
  }
  function command() {
    const args = [];
    for (;;) {
      const o = operand();
      if (!o) break;
      args.push(o);
    }
    if (args.length === 0) throw new TemplateError(`template: ${name}:${line}: missing value for command`);
    const first = args[0];
    if (first.t === "ident") {
      if (KEYWORDS.has(first.v)) throw new TemplateError(`template: ${name}:${line}: unexpected <${first.v}> in command`);
      if (!FUNCS[first.v]) throw new TemplateError(`template: ${name}:${line}: function "${first.v}" not defined`);
      return { fn: first.v, args: args.slice(1) };
    }
    if (args.length > 1) {
      throw new TemplateError(`template: ${name}:${line}: can't give argument to non-function ${show(first)}`);
    }
    return { value: first };
  }
  function pipeline(stop) {
    const cmds = [command()];
    while (peek()?.t === "|") {
      pos++;
      if (!peek() || peek().t === stop) throw new TemplateError(`template: ${name}:${line}: missing command`);
      cmds.push(command());
    }
    return cmds;
  }
  const p = pipeline(null);
  if (pos < toks.length) throw new TemplateError(`template: ${name}:${line}: unexpected "${toks[pos].t}" in operand`);
  return p;
}

function show(t) {
  if (t.t === "field") return "." + t.v.join(".");
  if (t.t === "str") return JSON.stringify(t.v);
  if (t.t === "num") return String(t.v);
  return t.t;
}

// -> a tree: [ {text} | {out, line} | {if: [[cond, body]...], else, line} | {with: cond, body, else} ]
export function parse(src, name) {
  const parts = splitActions(src, name);
  let pos = 0;
  function list(endAt) {
    const nodes = [];
    while (pos < parts.length) {
      const part = parts[pos];
      if (part.t === "text") {
        nodes.push({ text: part.v });
        pos++;
        continue;
      }
      const toks = tokens(part.v, name, part.line);
      const head = toks[0];
      if (head?.t === "ident" && (head.v === "end" || head.v === "else")) {
        if (!endAt) throw new TemplateError(`template: ${name}:${part.line}: unexpected {{${head.v}}}`);
        return { nodes, stop: part, toks };
      }
      pos++;
      if (head?.t === "ident" && (head.v === "if" || head.v === "with")) {
        const branches = [];
        let cond = parsePipeline(toks.slice(1), name, part.line);
        let elseBody = null;
        for (;;) {
          const r = list(true);
          if (!r.stop) throw new TemplateError(`template: ${name}:${part.line}: unexpected EOF`);
          branches.push([cond, r.nodes]);
          pos++;
          if (r.toks[0].v === "end") break;
          // else, or else if
          if (r.toks[1]?.t === "ident" && r.toks[1].v === "if" && head.v === "if") {
            cond = parsePipeline(r.toks.slice(2), name, r.stop.line);
            continue;
          }
          const e = list(true);
          if (!e.stop || e.toks[0].v !== "end") throw new TemplateError(`template: ${name}:${part.line}: expected end; found ${e.stop ? "{{else}}" : "EOF"}`);
          pos++;
          elseBody = e.nodes;
          break;
        }
        nodes.push({ [head.v]: branches, else: elseBody, line: part.line });
        continue;
      }
      if (head?.t === "ident" && KEYWORDS.has(head.v)) {
        throw new TemplateError(`template: ${name}:${part.line}: {{${head.v}}} is not part of kubectl-sim's helm (see README)`);
      }
      if (toks.length === 0) throw new TemplateError(`template: ${name}:${part.line}: missing value for command`);
      nodes.push({ out: parsePipeline(toks, name, part.line), line: part.line });
    }
    if (endAt) return { nodes, stop: null };
    return { nodes };
  }
  return list(false).nodes;
}

// ---------- values ----------

// Go values: string, boolean, null, an object (map), an array, and numbers tagged as
// { int: n } (int64) or plain JS numbers (float64).
export const Int = (n) => ({ __int: n });
const isInt = (v) => v && typeof v === "object" && "__int" in v;

export function truth(v) {
  if (v === null || v === undefined) return false;
  if (isInt(v)) return v.__int !== 0;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v.length > 0;
  if (typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v).length > 0;
  return true;
}

// Go's fmt %v of a float64: the shortest digits, with an exponent from 1e+06 up and below 1e-04
// (strconv 'g' with precision -1 decides at 6)
function goFloat(n) {
  if (n === 0) return "0";
  const exp = Math.floor(Math.log10(Math.abs(n)));
  if (exp < -4 || exp >= 6) return n.toExponential().replace(/e([+-])(\d)$/, "e$10$2");
  return String(n);
}

export function goString(v) {
  if (v === null || v === undefined) return "";
  if (isInt(v)) return String(v.__int);
  if (typeof v === "number") return goFloat(v);
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.map(inner).join(" ")}]`;
  if (typeof v === "object") return `map[${Object.keys(v).sort().map((k) => `${k}:${inner(v[k])}`).join(" ")}]`;
  return String(v);
}
// inside a map or slice a nil prints as <nil>
const inner = (v) => (v === null || v === undefined ? "<nil>" : goString(v));

function typeName(v) {
  if (v === null || v === undefined) return "<nil>";
  if (isInt(v)) return "int64";
  if (typeof v === "number") return "float64";
  if (typeof v === "string") return "string";
  if (typeof v === "boolean") return "bool";
  if (Array.isArray(v)) return "[]interface {}";
  return "map[string]interface {}";
}

const quoteGo = (s) => JSON.stringify(s).replace(/\\u([0-9a-f]{4})/g, (m, h) => (parseInt(h, 16) < 32 ? `\\x${h.slice(2)}` : m));

// Go's built-ins and the Sprig functions a first chart uses
const FUNCS = {
  quote: (...a) => a.filter((x) => x !== null && x !== undefined).map((x) => quoteGo(goString(x))).join(" "),
  squote: (...a) => a.filter((x) => x !== null && x !== undefined).map((x) => `'${goString(x)}'`).join(" "),
  default: (d, ...given) => (given.length && truth(given[given.length - 1]) ? given[given.length - 1] : d),
  upper: (s) => goString(s).toUpperCase(),
  lower: (s) => goString(s).toLowerCase(),
  trim: (s) => goString(s).trim(),
  toString: (s) => goString(s),
  not: (x) => !truth(x),
  and: (...a) => a.find((x) => !truth(x)) ?? a[a.length - 1],
  or: (...a) => a.find((x) => truth(x)) ?? a[a.length - 1],
  eq: (a, ...b) => b.some((x) => goString(x) === goString(a) && typeName(x).replace("int64", "n").replace("float64", "n") === typeName(a).replace("int64", "n").replace("float64", "n")),
  ne: (a, b) => !(goString(a) === goString(b)),
};

// ---------- execution ----------

function field(dot, path, name, line, expr) {
  let v = dot;
  for (let i = 0; i < path.length; i++) {
    if (v === null || v === undefined) {
      if (i === 0) return undefined;
      // .Values.a.b with a missing: Go stops on the nil map entry
      throw new TemplateError(`template: ${name}:${line}: executing "${name}" at <${expr}>: nil pointer evaluating interface {}.${path[i]}`, "exec");
    }
    if (typeof v !== "object" || Array.isArray(v) || isInt(v)) {
      throw new TemplateError(`template: ${name}:${line}: executing "${name}" at <${expr}>: can't evaluate field ${path[i]} in type ${typeName(v)}`, "exec");
    }
    v = v[path[i]];
  }
  return v;
}

function evalArg(a, dot, name, line) {
  if (a.t === "field") return field(dot, a.v, name, line, show(a));
  if (a.t === "str") return a.v;
  if (a.t === "num") return a.int ? Int(a.v) : a.v;
  if (a.t === "bool") return a.v;
  if (a.t === "nil") return null;
  if (a.t === "sub") return evalPipe(a.p, dot, name, line);
  if (a.t === "ident") throw new TemplateError(`template: ${name}:${line}: function "${a.v}" used as a value`);
  return undefined;
}

function evalPipe(cmds, dot, name, line) {
  let prev;
  let has = false;
  for (const c of cmds) {
    if (c.fn) {
      const args = c.args.map((a) => evalArg(a, dot, name, line));
      if (has) args.push(prev);
      if ((c.fn === "default" && args.length < 1) || (c.fn === "default" && args.length < 2 && !has)) {
        throw new TemplateError(`template: ${name}:${line}: executing "${name}" at <default>: wrong number of args for default: want at least 1 got 0`, "exec");
      }
      prev = FUNCS[c.fn](...args);
    } else {
      if (has) throw new TemplateError(`template: ${name}:${line}: can't give argument to non-function ${show(c.value)}`);
      prev = evalArg(c.value, dot, name, line);
    }
    has = true;
  }
  return prev;
}

function exec(nodes, dot, name, out) {
  for (const n of nodes) {
    if ("text" in n) out.push(n.text);
    else if (n.out) out.push(goString(evalPipe(n.out, dot, name, n.line)));
    else if (n.if) {
      let done = false;
      for (const [cond, body] of n.if) {
        if (truth(evalPipe(cond, dot, name, n.line))) {
          exec(body, dot, name, out);
          done = true;
          break;
        }
      }
      if (!done && n.else) exec(n.else, dot, name, out);
    } else if (n.with) {
      const [cond, body] = n.with[0];
      const v = evalPipe(cond, dot, name, n.line);
      if (truth(v)) exec(body, v, name, out);
      else if (n.else) exec(n.else, dot, name, out);
    }
  }
}

export function render(src, name, data) {
  const tree = parse(src, name);
  const out = [];
  exec(tree, data, name, out);
  return out.join("");
}
