// Command-line splitting (POSIX-shell-like quoting) and cobra-style flag
// parsing for the subset of kubectl we support.

export class UsageError extends Error {}

export function tokenize(line) {
  const out = [];
  let cur = "";
  let has = false;
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q === "'") {
      if (c === "'") q = null;
      else cur += c;
      continue;
    }
    if (q === '"') {
      if (c === '"') q = null;
      else if (c === "\\" && /["\\$`]/.test(line[i + 1] ?? "")) cur += line[++i];
      else cur += c;
      continue;
    }
    if (c === "'" || c === '"') {
      q = c;
      has = true;
      continue;
    }
    if (c === "\\" && i + 1 < line.length) {
      cur += line[++i];
      has = true;
      continue;
    }
    if (/\s/.test(c)) {
      if (has || cur) out.push(cur);
      cur = "";
      has = false;
      continue;
    }
    cur += c;
  }
  if (q) throw new UsageError(`unterminated ${q === "'" ? "single" : "double"} quote`);
  if (has || cur) out.push(cur);
  return out;
}

// spec: { name: { short?, type: "bool"|"string"|"int"|"array", default? } }
export function parseFlags(args, spec, commandPath) {
  const flags = {};
  const positional = [];
  let dashArgs = null;
  const byShort = {};
  for (const [name, def] of Object.entries(spec)) {
    if (def.short) byShort[def.short] = name;
    if (def.type === "array") flags[name] = [];
    else if (def.default !== undefined) flags[name] = def.default;
  }
  const set = (name, value, raw) => {
    const def = spec[name];
    if (def.type === "bool") {
      if (value === undefined) flags[name] = true;
      else if (value === "true" || value === "false") flags[name] = value === "true";
      else throw new UsageError(`invalid argument "${value}" for "${raw}" flag: strconv.ParseBool: parsing "${value}": invalid syntax`);
    } else if (def.type === "int") {
      if (!/^-?\d+$/.test(value)) {
        throw new UsageError(`invalid argument "${value}" for "${raw}" flag: strconv.ParseInt: parsing "${value}": invalid syntax\nSee '${commandPath} --help' for usage.`);
      }
      flags[name] = Number(value);
    } else if (def.type === "array") {
      flags[name].push(value);
    } else {
      flags[name] = value;
    }
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      dashArgs = args.slice(i + 1);
      break;
    }
    if (a.startsWith("--") && a.length > 2) {
      const eq = a.indexOf("=");
      const name = eq >= 0 ? a.slice(2, eq) : a.slice(2);
      if (!spec[name]) throw new UsageError(`unknown flag: --${name}\nSee '${commandPath} --help' for usage.`);
      if (spec[name].type === "bool") {
        set(name, eq >= 0 ? a.slice(eq + 1) : undefined, `--${name}`);
      } else if (eq >= 0) {
        set(name, a.slice(eq + 1), `--${name}`);
      } else {
        // cobra adds the same hint as for an unknown flag (k3s v1.34.1, 22 Dec 2026)
        if (i + 1 >= args.length) throw new UsageError(`flag needs an argument: --${name}\nSee '${commandPath} --help' for usage.`);
        set(name, args[++i], `--${name}`);
      }
      continue;
    }
    if (a.startsWith("-") && a.length > 1 && !/^-\d/.test(a)) {
      // shorthand cluster: -it, -n ns, -nns, -o=yaml
      let j = 1;
      while (j < a.length) {
        const ch = a[j];
        const name = byShort[ch];
        if (!name) throw new UsageError(`unknown shorthand flag: '${ch}' in -${a.slice(j)}\nSee '${commandPath} --help' for usage.`);
        const def = spec[name];
        if (def.type === "bool") {
          if (a[j + 1] === "=") {
            set(name, a.slice(j + 2), `-${ch}`);
            break;
          }
          set(name, undefined, `-${ch}`);
          j++;
          continue;
        }
        let value = a.slice(j + 1);
        if (value.startsWith("=")) value = value.slice(1);
        if (value === "") {
          if (i + 1 >= args.length) throw new UsageError(`flag needs an argument: '${ch}' in -${ch}\nSee '${commandPath} --help' for usage.`);
          value = args[++i];
        }
        set(name, value, `-${ch}`);
        break;
      }
      continue;
    }
    positional.push(a);
  }
  return { flags, positional, dashArgs };
}
