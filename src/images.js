// Small simulated images that a Kubernetes course reaches for first.
// Webernetes runs no real images; these imitate what a learner sees from the
// real ones: what they log, which port they listen on, how they exit.

import { BaseImage } from "@ngrok/webernetes";
import { markOOMKilled } from "./oom.js";

// The welcome page of the official image, byte for byte (615 bytes; k3s v1.34.1, 17 Dec 2026).
const NGINX_PAGE = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
<style>
html { color-scheme: light dark; }
body { width: 35em; margin: 0 auto;
font-family: Tahoma, Verdana, Arial, sans-serif; }
</style>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and
working. Further configuration is required.</p>

<p>For online documentation and support please refer to
<a href="http://nginx.org/">nginx.org</a>.<br/>
Commercial support is available at
<a href="http://nginx.com/">nginx.com</a>.</p>

<p><em>Thank you for using nginx.</em></p>
</body>
</html>
`;
const NGINX_404 = `<html>\r
<head><title>404 Not Found</title></head>\r
<body>\r
<center><h1>404 Not Found</h1></center>\r
<hr><center>nginx/RELEASE</center>\r
</body>\r
</html>\r
`;

const NGINX_403 = `<html>\r
<head><title>403 Forbidden</title></head>\r
<body>\r
<center><h1>403 Forbidden</h1></center>\r
<hr><center>nginx/RELEASE</center>\r
</body>\r
</html>\r
`;
// The error page the official image ships next to index.html (497 bytes).
const NGINX_50X = `<!DOCTYPE html>
<html>
<head>
<title>Error</title>
<style>
html { color-scheme: light dark; }
body { width: 35em; margin: 0 auto;
font-family: Tahoma, Verdana, Arial, sans-serif; }
</style>
</head>
<body>
<h1>An error occurred.</h1>
<p>Sorry, the page you are looking for is currently unavailable.<br/>
Please try again later.</p>
<p>If you are the system administrator of this resource then you should check
the error log for details.</p>
<p><em>Faithfully yours, nginx.</em></p>
</body>
</html>
`;
const NGINX_ROOT = "/usr/share/nginx/html";
const KUBELET_MINOR = "1.34";

// `ls DIR` over the container's files: the names directly under DIR, one per line (what ls
// prints when its output is not a terminal, as under `kubectl exec` without -t).
function lsBasic(ctx, argv, gnu) {
  if (argv[0] !== "ls") return undefined;
  const args = argv.slice(1).filter((a) => !a.startsWith("-"));
  const dir = (args[0] ?? "/").replace(/\/+$/, "") || "/";
  const files = [...(ctx.fs.files?.keys?.() ?? [])];
  if (files.includes(dir)) {
    ctx.writeStdout(`${args[0]}\n`);
    return 0;
  }
  const prefix = dir === "/" ? "/" : dir + "/";
  const names = new Set();
  for (const f of files) if (f.startsWith(prefix)) names.add(f.slice(prefix.length).split("/")[0]);
  // /tmp is there in every image, and empty until somebody writes to it: no output, exit 0
  if (names.size === 0 && dir === "/tmp") return 0;
  if (names.size === 0) {
    ctx.writeStderr(gnu ? `ls: cannot access '${args[0]}': No such file or directory\n` : `ls: ${args[0]}: No such file or directory\n`);
    return gnu ? 2 : 1;
  }
  ctx.writeStdout([...names].sort().join("\n") + "\n");
  return 0;
}

// `rm FILE…`: a file that is not there is an error and exit code 1 unless -f is given
// (nginx's Debian: "rm: cannot remove '/x': No such file or directory"; busybox:
// "rm: can't remove '/x': No such file or directory"; k3s v1.34.1, 19 Dec 2026).
function rmBasic(ctx, argv, gnu) {
  if (argv[0] !== "rm") return undefined;
  const force = argv.slice(1).some((a) => /^-[a-zA-Z]*f/.test(a));
  let code = 0;
  for (const path of argv.slice(1).filter((a) => !a.startsWith("-"))) {
    if (ctx.fs.delete(path)) continue;
    if (force) continue;
    ctx.writeStderr(gnu ? `rm: cannot remove '${path}': No such file or directory\n` : `rm: can't remove '${path}': No such file or directory\n`);
    code = 1;
  }
  return code;
}

// Who is calling. A Webernetes HTTP handler gets the request but not the peer address; the
// network announces every request with its hops, so sim.js notes the caller's IP per request id
// and the access log reads it here.
const REQUEST_ID = "X-Webernetes-Request-Id";
const callers = new WeakMap(); // network -> Map(request id -> caller IP)
export function noteCaller(network, id, ip) {
  let m = callers.get(network);
  if (!m) callers.set(network, (m = new Map()));
  m.set(id, ip);
  if (m.size > 500) m.delete(m.keys().next().value);
}
function callerOf(ctx, req) {
  const id = req.header?.[REQUEST_ID]?.[0] ?? req.header?.[REQUEST_ID.toLowerCase()]?.[0];
  const m = callers.get(ctx.runtime?.network);
  const ip = id !== undefined ? m?.get(id) : undefined;
  if (id !== undefined) m?.delete(id);
  return ip;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function nginxTime(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}/${pad2(d.getUTCMonth() + 1)}/${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function accessTime(ms) {
  const d = new Date(ms);
  return `${pad2(d.getUTCDate())}/${MONTHS[d.getUTCMonth()]}/${d.getUTCFullYear()}:${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} +0000`;
}

function nowMs(ctx) {
  // The process context carries the cluster clock.
  return ctx.container?.runtime?.clock?.nowMs?.() ?? Date.now();
}

// The last release of each nginx line the course uses, which is what the
// official image tag resolves to: `nginx -v` in nginx:1.25 says 1.25.5.
export const NGINX_RELEASES = { "1.25": "1.25.5", "1.26": "1.26.3", "1.27": "1.27.5" };

// The ENV lines of an image, as `env` prints them inside a pod after PATH and HOSTNAME
// (nginx:1.25 on k3s v1.34.1, 18 Dec 2026). busybox sets none.
const IMAGE_ENV = {
  "nginx:1.25": [["NGINX_VERSION", "1.25.5"], ["NJS_VERSION", "0.8.4"], ["NJS_RELEASE", "3~bookworm"], ["PKG_RELEASE", "1~bookworm"]],
  "nginx:1.26": [["NGINX_VERSION", "1.26.3"], ["NJS_VERSION", "0.8.9"], ["NJS_RELEASE", "1~bookworm"], ["PKG_RELEASE", "1~bookworm"], ["DYNPKG_RELEASE", "2~bookworm"]],
  "nginx:1.27": [["NGINX_VERSION", "1.27.5"], ["NJS_VERSION", "0.8.10"], ["NJS_RELEASE", "1~bookworm"], ["PKG_RELEASE", "1~bookworm"], ["DYNPKG_RELEASE", "1~bookworm"]],
};
export function imageEnv(image) {
  const ref = String(image ?? "").replace(/^docker\.io\/(library\/)?/, "");
  return IMAGE_ENV[ref] ?? [];
}

// `echo` and `sh -c` with $NAME, for looking at a container's environment:
//   kubectl exec app -- sh -c 'echo $COLOR'
// Webernetes's sh -c splits words and runs the first; here $NAME and ${NAME} are filled in from
// the environment first (not inside single quotes), as a shell does. No pipes, no ; and no &&.
function expandVars(text, env) {
  let out = "";
  let single = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'") single = !single;
    if (ch === "$" && !single) {
      const m = /^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/.exec(text.slice(i));
      if (m) {
        out += env.get(m[1] ?? m[2]) ?? "";
        i += m[0].length - 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

// -> an exit code if the command is one of these, otherwise undefined
async function shellBasics(image, ctx, argv) {
  if (argv[0] === "echo") {
    const noNewline = argv[1] === "-n";
    ctx.writeStdout(argv.slice(noNewline ? 2 : 1).join(" ") + (noNewline ? "" : "\n"));
    return 0;
  }
  if (argv[0] === "sh" && argv[1] === "-c" && argv[2] !== undefined) {
    const script = expandVars(argv[2], ctx.env);
    const list = splitShellList(script);
    if (list.length > 1 || list[0]?.op !== undefined || /^\s*exit\b/.test(script)) return await runShellList(image, ctx, list);
    return await simpleCommand(image, ctx, image.splitShellWords(script));
  }
  return undefined;
}

// A command list as a container's program writes it: `echo starting; echo DATABASE_URL is not set;
// exit 1`, `a && b`, `a || b`. Each part is one simple command; `exit N` ends the shell with N, and
// a list without `exit` ends with its last command's code, as sh does. (Before 0.1.10 the whole text
// after the first word was echoed and the container ended 0, Completed, where a real one ends 1, Error.)
function splitShellList(text) {
  const out = [];
  let cur = "", q = null, prevOp;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === q) q = null; cur += c; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    const two = text.slice(i, i + 2);
    if (c === ";" || two === "&&" || two === "||") {
      out.push({ text: cur, op: prevOp }); cur = ""; prevOp = c === ";" ? ";" : two;
      if (c !== ";") i++;
      continue;
    }
    cur += c;
  }
  out.push({ text: cur, op: prevOp });
  return out.filter((p) => p.text.trim() || p.op === undefined);
}

async function runShellList(image, ctx, list) {
  let code = 0;
  for (const { text, op } of list) {
    if (op === "&&" && code !== 0) continue;
    if (op === "||" && code === 0) continue;
    const parts = image.splitShellWords(text);
    if (parts[0] === "exit") return parts[1] === undefined ? code : Number(parts[1]) & 255;
    code = await simpleCommand(image, ctx, parts);
  }
  return code;
}

async function simpleCommand(image, ctx, parts) {
    if (parts.length === 0) return 0;
    // echo … >&2: the same line on stderr (the container's log has both)
    if (parts[0] === "echo" && (parts.at(-1) === ">&2" || parts.at(-1) === "1>&2")) {
      ctx.writeStderr(parts.slice(1, -1).join(" ") + "\n");
      return 0;
    }
    // sh -c 'echo ok > /usr/share/nginx/html/status': one redirect into a file, nothing more
    const to = parts.indexOf(">");
    if (parts[0] === "echo" && to > 0 && to === parts.length - 2) {
      const file = parts[to + 1];
      const dir = file.slice(0, file.lastIndexOf("/"));
      if (dir && dir !== NGINX_ROOT && dir !== "/tmp") {
        ctx.writeStderr(`sh: can't create ${file}: nonexistent directory\n`);
        return 1;
      }
      ctx.fs.write(file, parts.slice(1, to).join(" ") + "\n");
      return 0;
    }
    return await image.exec(ctx, parts);
}

export function nginxImage(version) {
  const release = NGINX_RELEASES[version] ?? version;
  return class NginxImage extends BaseImage {
    static imageName = "nginx";
    static imageVersion = version;
    defaultCommand = ["nginx", "-g", "daemon off;"];

    async exec(ctx, argv) {
      const basic = await shellBasics(this, ctx, argv);
      if (basic !== undefined) return basic;
      if (argv[0] === "nginx" && argv[1] === "-v" && argv.length === 2) {
        ctx.writeStderr(`nginx version: nginx/${release}\n`);
        return 0;
      }
      if (argv[0] === "cat" && argv[1] === "/etc/hostname" && argv.length === 2) {
        ctx.writeStdout(`${ctx.pod?.name ?? ""}\n`);
        return 0;
      }
      const listed = lsBasic(ctx, argv, true) ?? rmBasic(ctx, argv, true);
      if (listed !== undefined) return listed;
      if (argv[0] !== "nginx") return super.exec(ctx, argv);
      const t = nginxTime(nowMs(ctx));
      // the two files of the official image; a new container starts with them again
      ctx.fs.write(`${NGINX_ROOT}/index.html`, NGINX_PAGE);
      ctx.fs.write(`${NGINX_ROOT}/50x.html`, NGINX_50X);
      ctx.writeStdout(
        "/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration\n" +
          "/docker-entrypoint.sh: Configuration complete; ready for start up\n",
      );
      ctx.writeStderr(
        `${t} [notice] 1#1: nginx/${release}\n` + `${t} [notice] 1#1: start worker processes\n`,
      );
      let requests = 0; // nginx numbers its connections: *1, *2, …
      ctx.listenHttp(80, async (_c, req) => {
        const path = req.url?.pathname ?? "/";
        // what is on the container's disk decides: `rm index.html` and / is a directory nginx may
        // not list (403), `touch healthz` and /healthz answers 200 with nothing in it
        const file = path.endsWith("/") ? `${NGINX_ROOT}${path}index.html` : `${NGINX_ROOT}${path}`;
        // a file on the way ("/api" is a file, "/api/users" is asked for): 404, "Not a directory"
        const parts = path.split("/").filter(Boolean);
        const blocked = parts.slice(0, -1).some((_, n) => ctx.fs.read(`${NGINX_ROOT}/${parts.slice(0, n + 1).join("/")}`) !== undefined) || (path.endsWith("/") && parts.length > 0 && ctx.fs.read(`${NGINX_ROOT}/${parts.join("/")}`) !== undefined);
        const found = blocked ? undefined : ctx.fs.read(file);
        const ok = found !== undefined;
        // only the root is a directory here: "/" without its index.html may not be listed (403);
        // "/status/" names a directory that does not exist (404)
        const status = ok ? 200 : path === "/" ? 403 : 404;
        const body = ok ? found : (status === 403 ? NGINX_403 : NGINX_404).replace("RELEASE", release);
        // the kubelet names its own version: kube-probe/1.34 on the v1.34 cluster the course was
        // captured on (Webernetes says 1.36)
        const probe = req.header?.["X-Webernetes-Health-Check"] !== undefined;
        const ua = (req.header?.["user-agent"]?.[0] ?? req.header?.["User-Agent"]?.[0] ?? "-").replace(/^kube-probe\/\d+\.\d+$/, `kube-probe/${KUBELET_MINOR}`);
        // $remote_addr is the caller, not this pod
        const peer = callerOf(ctx, req) ?? "-";
        requests++;
        if (!ok) {
          // the kubelet always writes the port into Host ("10.42.0.4:80"); wget leaves out :80
          let host = req.host || req.header?.Host?.[0] || req.url?.host || "";
          if (probe && !/:\d+$/.test(host)) host += `:${req.url?.port || 80}`;
          const errno = blocked ? "20: Not a directory" : "2: No such file or directory";
          const what =
            status === 403
              ? `directory index of "${NGINX_ROOT}${path}" is forbidden`
              : path.endsWith("/")
                ? `"${NGINX_ROOT}${path}index.html" is not found (${errno})`
                : `open() "${NGINX_ROOT}${path}" failed (${errno})`;
          ctx.writeStderr(`${nginxTime(nowMs(ctx))} [error] 30#30: *${requests} ${what}, client: ${peer}, server: localhost, request: "${req.method} ${path} HTTP/1.1", host: "${host}"\n`);
        }
        // the last field is $http_x_forwarded_for: "-" for a direct call, the caller's address when
        // the request came through the ingress controller (peer is then the controller's pod)
        const forwarded = req.header?.["X-Forwarded-For"]?.[0] ?? req.header?.["x-forwarded-for"]?.[0] ?? "-";
        ctx.writeStdout(`${peer} - - [${accessTime(nowMs(ctx))}] "${req.method} ${path}${req.url?.search ?? ""} HTTP/1.1" ${status} ${body.length} "-" "${ua}" "${forwarded}"\n`);
        return { status, header: { "content-type": ["text/html"] }, body };
      });
      // The official image stops nginx with SIGQUIT (graceful) and nginx exits
      // 0, so a stopped container is "Completed", exit code 0, not 143.
      const code = await ctx.waitUntilKilled();
      return code === 143 ? 0 : code;
    }
  };
}

// Kubernetes memory quantity ("128Mi", "1G", "500M", "1e3") to bytes.
export function parseQuantity(q) {
  if (q === undefined || q === null || q === "") return undefined;
  if (typeof q === "number") return q;
  const m = /^([+-]?[0-9.]+(?:[eE][+-]?\d+)?)\s*([a-zA-Z]*)$/.exec(String(q).trim());
  if (!m) return undefined;
  const n = Number(m[1]);
  const suffixes = {
    "": 1,
    m: 1e-3,
    k: 1e3,
    K: 1e3,
    M: 1e6,
    G: 1e9,
    T: 1e12,
    P: 1e15,
    E: 1e18,
    Ki: 1024,
    Mi: 1024 ** 2,
    Gi: 1024 ** 3,
    Ti: 1024 ** 4,
    Pi: 1024 ** 5,
    Ei: 1024 ** 6,
  };
  if (!(m[2] in suffixes)) return undefined;
  return n * suffixes[m[2]];
}

// The container's memory limit in bytes, or undefined if it has none.
export function memoryLimitBytes(ctx) {
  return parseQuantity(ctx.container?.apiContainer?.resources?.limits?.memory);
}

// stress(1) sizes: b, k, m, g as powers of 1024 (the tool's own convention).
function stressBytes(s) {
  const m = /^(\d+)([bBkKmMgG]?)$/.exec(String(s ?? ""));
  if (!m) return undefined;
  const mult = { "": 1, b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[m[2].toLowerCase()];
  return Number(m[1]) * mult;
}

// polinux/stress, the image the Kubernetes documentation uses in
// "Assign Memory Resources to Containers and Pods":
//   command: ["stress"]
//   args: ["--vm", "1", "--vm-bytes", "150M", "--vm-hang", "1"]
// If --vm-bytes is above the container's memory limit, the container is
// OOM-killed (exit code 137, reason OOMKilled), as on a real node.
export class StressImage extends BaseImage {
  static imageName = "polinux/stress";
  static imageVersion = "1.0";
  defaultCommand = ["stress"];

  async exec(ctx, argv) {
    if (argv[0] !== "stress") return super.exec(ctx, argv);
    const args = argv.slice(1);
    const get = (name) => {
      const i = args.indexOf(name);
      return i >= 0 ? args[i + 1] : undefined;
    };
    const vm = Number(get("--vm") ?? get("-m") ?? 0);
    const cpu = Number(get("--cpu") ?? get("-c") ?? 0);
    const bytesArg = get("--vm-bytes") ?? "256M";
    const bytes = stressBytes(bytesArg);
    if (vm > 0 && bytes === undefined) {
      ctx.writeStderr(`stress: FAIL: [1] (1) invalid number in size: ${bytesArg}\n`);
      return 1;
    }
    ctx.writeStdout(`stress: info: [1] dispatching hogs: ${cpu} cpu, 0 io, ${vm} vm, 0 hdd\n`);
    const limit = memoryLimitBytes(ctx);
    if (vm > 0 && limit !== undefined && bytes * vm > limit) {
      // The kernel kills the hog shortly after it touches the memory.
      await ctx.sleep(1000);
      markOOMKilled(ctx);
      return 137;
    }
    const timeout = get("--timeout") ?? get("-t");
    if (timeout) {
      const secs = Number(String(timeout).replace(/s$/, ""));
      await ctx.sleep(secs * 1000);
      ctx.writeStdout(`stress: info: [1] successful run completed in ${secs}s\n`);
      return 0;
    }
    return await ctx.waitUntilKilled();
  }
}

// busybox:1.36 with a wget that answers as BusyBox v1.36.1 does inside a pod (k3s v1.34.1,
// 17 Dec 2026): the name is looked up through the pod's DNS, a Service with no ready endpoint
// refuses the connection, a port the Service does not have is silence until the timeout.
// It never leaves the simulated cluster: a name the cluster DNS does not know is a bad address.
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

function wgetArgs(argv) {
  const o = { quiet: false, out: null, timeout: null, url: null, bad: null, headers: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") continue;
    // --header 'Host: shop.example' (or --header='…'): one header line, sent as it is written
    if (a === "--header" || a.startsWith("--header=")) {
      const v = a === "--header" ? argv[++i] : a.slice("--header=".length);
      if (v === undefined) {
        o.bad = "wget: option '--header' requires an argument";
        break;
      }
      const colon = v.indexOf(":");
      if (colon > 0) o.headers[v.slice(0, colon).trim()] = v.slice(colon + 1).trim();
      continue;
    }
    if (a.startsWith("--")) {
      o.bad = `wget: unrecognized option '${a}'`;
      break;
    }
    if (!a.startsWith("-") || a === "-") {
      o.url ??= a;
      continue;
    }
    for (let j = 1; j < a.length; j++) {
      const f = a[j];
      if (f === "q") o.quiet = true;
      else if (f === "S" || f === "c") continue;
      else if (f === "O" || f === "T") {
        const rest = a.slice(j + 1);
        const v = rest !== "" ? rest : argv[++i];
        if (v === undefined) o.bad = `wget: option requires an argument -- '${f}'`;
        else if (f === "O") o.out = v;
        else o.timeout = Number(v);
        break;
      } else {
        o.bad = `wget: invalid option -- '${f}'`;
        break;
      }
    }
  }
  return o;
}

// `wget` with no URL or an unknown option, as busybox:1.36 prints it.
const WGET_USAGE = `BusyBox v1.36.1 (2023-05-18 22:34:17 UTC) multi-call binary.

Usage: wget [-cqS] [--spider] [-O FILE] [-o LOGFILE] [--header STR]
\t[--post-data STR | --post-file FILE] [-Y on/off]
\t[--no-check-certificate] [-P DIR] [-U AGENT] [-T SEC] URL...

Retrieve files via HTTP or FTP

\t--spider\tOnly check URL existence: $? is 0 if exists
\t--header STR\tAdd STR (of form 'header: value') to headers
\t--post-data STR\tSend STR using POST method
\t--post-file FILE\tSend FILE using POST method
\t--no-check-certificate\tDon't validate the server's certificate
\t-c\t\tContinue retrieval of aborted transfer
\t-q\t\tQuiet
\t-P DIR\t\tSave to DIR (default .)
\t-S    \t\tShow server response
\t-T SEC\t\tNetwork read timeout is SEC seconds
\t-O FILE\t\tSave to FILE ('-' for stdout)
\t-o LOGFILE\tLog messages to FILE
\t-U STR\t\tUse STR for User-Agent header
\t-Y on/off\tUse proxy
`;

async function busyboxWget(ctx, argv) {
  const o = wgetArgs(argv);
  if (o.bad || !o.url) {
    ctx.writeStderr(`${o.bad ? o.bad + "\n" : ""}${WGET_USAGE}`);
    return 1;
  }
  let u;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(o.url) ? o.url : `http://${o.url}`);
  } catch {
    ctx.writeStderr(`wget: bad address '${o.url}'\n`);
    return 1;
  }
  if (u.protocol !== "http:") {
    ctx.writeStderr("wget: not an http or ftp url: " + o.url + "\n");
    return 1;
  }
  const host = u.hostname;
  const port = Number(u.port || 80);
  const network = ctx.runtime?.network;
  const me = ctx.pod?.config?.pod;
  let ip = IPV4.test(host) ? host : undefined;
  if (!ip && (host === "localhost")) ip = "127.0.0.1";
  if (!ip) {
    const answer = await network.resolveDns(me, host, "A").catch(() => undefined);
    ip = answer?.answers?.find((a) => a.type === "A")?.address;
  }
  if (!ip) {
    ctx.writeStderr(`wget: bad address '${host}'\n`);
    return 1;
  }
  const refused = () => {
    ctx.writeStderr(`wget: can't connect to remote host (${ip}): Connection refused\n`);
    return 1;
  };
  const services = (await ctx.api.corev1.listServiceForAllNamespaces()).items ?? [];
  // k3s's service load balancer listens on every node for a LoadBalancer Service's own ports:
  // http://<node address> reaches traefik as http://traefik.kube-system does
  const lb = network?.nodeNamesByIp?.has?.(ip) ? services.find((s) => s.metadata?.annotations?.["webernetes.ngrok.com/load-balancer"] !== undefined && (s.spec?.ports ?? []).some((p) => p.port === port)) : undefined;
  const shownIp = ip;
  if (lb) ip = lb.spec.clusterIP;
  const svc = services.find((s) => s.spec?.clusterIP === ip);
  if (svc && !(svc.spec?.ports ?? []).some((p) => p.port === port)) {
    // nothing answers on a port the Service does not have: the packets are dropped
    // (a real wget waits out -T first; the simulated clock may be paused, so the answer is at once)
    // with -T: "download timed out" after SEC seconds; without: the kernel gives up after about
    // two minutes (134 s measured) with "Connection timed out"
    ctx.writeStderr(o.timeout ? "wget: download timed out\n" : `wget: can't connect to remote host (${ip}): Connection timed out\n`);
    return 1;
  }
  let res;
  try {
    res = await ctx.fetch(`http://${ip}:${port}${u.pathname}${u.search}`, { headers: { Host: u.host, "User-Agent": "Wget", ...o.headers } });
  } catch {
    return refused();
  }
  if (!o.quiet) ctx.writeStderr(`Connecting to ${u.host} (${shownIp}:${port})\n`);
  if (res.status < 200 || res.status >= 300) {
    const reason = { 404: "Not Found", 403: "Forbidden", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable" }[res.status] ?? "";
    ctx.writeStderr(`wget: server returned error: HTTP/1.1 ${res.status} ${reason}\n`);
    return 1;
  }
  const body = res.body ?? "";
  const bar = (name) => `${name.padEnd(20)} 100% |********************************|${String(body.length).padStart(6)}  0:00:00 ETA\n`;
  if (o.out === "-") {
    if (!o.quiet) ctx.writeStderr("writing to stdout\n");
    ctx.writeStdout(body);
    if (!o.quiet) ctx.writeStderr(bar("-") + "written to stdout\n");
    return 0;
  }
  const file = o.out ?? (u.pathname.split("/").filter(Boolean).at(-1) || "index.html");
  if (!o.out && ctx.fs.has(file)) {
    ctx.writeStderr(`wget: can't open '${file}': File exists\n`);
    return 1;
  }
  if (file !== "/dev/null") ctx.fs.write(file, body);
  // an empty answer draws no progress line (seen with -O /dev/null on a 0-byte file, 19 Dec 2026)
  if (!o.quiet) ctx.writeStderr(`saving to '${file}'\n` + (body.length ? bar(file) : "") + `'${file}' saved\n`);
  return 0;
}

export class BusyBox extends BaseImage {
  static imageName = "busybox";
  static imageVersion = "1.36";

  // `sleep 3600` (or a shell) as the container's first process has no handler for SIGTERM, and
  // the kernel does not deliver a signal process 1 has no handler for. So a stop is: SIGTERM,
  // nothing happens, the grace period (30 s by default) runs out, SIGKILL, exit code 137
  // (k3s v1.34.1, 19 Dec 2026: a container killed by its liveness probe came back 45 s later
  // with Last State Error, Exit Code 137).
  async signalHandler() {}

  async exec(ctx, argv) {
    const basic = await shellBasics(this, ctx, argv);
    if (basic !== undefined) return basic;
    if (argv[0] === "wget") return busyboxWget(ctx, argv.slice(1));
    // `tail /dev/zero` never finds a line end, so it keeps everything it reads: a memory leak in
    // four words. Under a memory limit the kernel kills it within a second, and it had printed
    // nothing (k3s v1.34.1, 20 Dec 2026: OOMKilled, exit code 137, started and finished in the
    // same second, an empty log). Without a limit it would take the node's memory; here it just
    // keeps running.
    if (argv[0] === "tail" && argv[1] === "/dev/zero" && argv.length === 2) {
      if (memoryLimitBytes(ctx) !== undefined) {
        await ctx.sleep(400);
        markOOMKilled(ctx);
        return 137;
      }
      return await ctx.waitUntilKilled();
    }
    const listed = lsBasic(ctx, argv, false) ?? rmBasic(ctx, argv, false);
    if (listed !== undefined) return listed;
    if (argv[0] === "hostname" && argv.length === 1) {
      ctx.writeStdout(`${ctx.pod?.name ?? ctx.pod?.config?.pod?.metadata?.name ?? ""}\n`);
      return 0;
    }
    return super.exec(ctx, argv);
  }
}

// stress-ng sizes: K, M, G as powers of 1024 (its own convention), a bare number is bytes.
function stressNgBytes(s) {
  const m = /^(\d+)([bBkKmMgG]?)$/.exec(String(s ?? ""));
  if (!m) return undefined;
  return Number(m[1]) * { "": 1, b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[m[2].toLowerCase()];
}

// ghcr.io/colinianking/stress-ng, the tool's own image, built for amd64 and arm64 (polinux/stress
// is amd64 only: on an arm64 node it dies with "exec format error", 20 Dec 2026). Its entrypoint
// is stress-ng, so a pod gives only args:
//   args: ["--vm", "1", "--vm-bytes", "250M"]   one worker that fills 250 MB and keeps it
//   args: ["--cpu", "1"]                        one worker that spins a core
// Checked on k3s v1.34.1, 20 Dec 2026: with --vm-bytes above the container's memory limit the
// whole container is killed (OOMKilled, exit code 137, started and finished in the same second)
// and restarted into CrashLoopBackOff; under the limit it runs. A CPU worker over its CPU limit
// is slowed down, never killed. The real log has two more lines, from the worker, with numbers
// of the machine it ran on ("using 250MB per stressor instance (total 250MB of 260.07MB
// available memory)"); only the two lines of process 1 are printed here.
export class StressNgImage extends BaseImage {
  static imageName = "ghcr.io/colinianking/stress-ng";
  static imageVersion = "latest";
  defaultCommand = ["stress-ng"];

  async exec(ctx, argv) {
    const args = argv[0] === "stress-ng" ? argv.slice(1) : argv[0]?.startsWith("-") ? argv : null;
    if (args === null) return super.exec(ctx, argv);
    const get = (...names) => {
      for (const n of names) {
        const i = args.indexOf(n);
        if (i >= 0) return args[i + 1];
      }
      return undefined;
    };
    const vm = Number(get("--vm", "-m") ?? 0);
    const cpu = Number(get("--cpu", "-c") ?? 0);
    const timeout = get("--timeout", "-t");
    if (vm + cpu === 0) {
      ctx.writeStdout("stress-ng: info:  [1] no stress workers invoked\n");
      return 0;
    }
    const bytesArg = get("--vm-bytes");
    const bytes = bytesArg === undefined ? 256 * 1024 ** 2 : stressNgBytes(bytesArg);
    if (vm > 0 && bytes === undefined) {
      ctx.writeStderr(`stress-ng: error: [1] Value ${bytesArg} is an invalid size\n`);
      return 1;
    }
    if (!timeout) ctx.writeStdout("stress-ng: info:  [1] defaulting to a 1 day run per stressor\n");
    // the workers in the order they were asked for
    const hogs = [];
    for (const a of args) {
      if ((a === "--cpu" || a === "-c") && cpu) hogs.push(`${cpu} cpu`);
      if ((a === "--vm" || a === "-m") && vm) hogs.push(`${vm} vm`);
    }
    ctx.writeStdout(`stress-ng: info:  [1] dispatching hogs: ${hogs.join(", ")}\n`);
    const limit = memoryLimitBytes(ctx);
    if (vm > 0 && limit !== undefined && bytes * vm > limit) {
      await ctx.sleep(400);
      markOOMKilled(ctx);
      return 137;
    }
    if (timeout) {
      await ctx.sleep(Number(String(timeout).replace(/s$/, "")) * 1000);
      return 0;
    }
    return await ctx.waitUntilKilled();
  }
}

// ---------------------------------------------------------------------------------------------
// The ingress controller of k3s: traefik. One pod in kube-system, listening on 8000 (the
// Service's port 80). It reads the Ingress objects of its class and routes a request by its Host
// header and its path, as measured on k3s v1.34.1 with traefik 3.5.1 (22 Dec 2026):
//   no rule for this host and path                 404 (traefik's own)
//   the Service is not there, or has no such port  404 (traefik makes no route for the rule)
//   the Service has no ready pod                   503
//   otherwise the request goes to a pod of the Service, path unchanged ("/api" stays "/api"),
//   with X-Forwarded-For naming the caller; the pod sees traefik's address as its client.
// Host names are compared without their case and without a port. `Prefix` is a plain prefix of the
// path here ("/apix" went to the Service of "/api"), `Exact` the whole path, the query left out.
// Of two rules that both match, the longer rule wins (see traefikRule below); two Ingresses with
// the same host and path are taken by namespace and name — one case seen (shop before twin), not
// a law. A real traefik takes up a change within a second or two; here it is at once.
export const TRAEFIK_IMAGE = "rancher/mirrored-library-traefik";
export const TRAEFIK_VERSION = "3.5.1";
export const INGRESS_CLASS = "traefik";
const ingressStores = new WeakMap(); // the cluster's network -> its Ingress objects
export function bindIngresses(network, map) {
  if (network) ingressStores.set(network, map);
}

// traefik orders its routes by the length of the rule it writes for each path, longest first:
//   Host(`shop.example`) && PathPrefix(`/api`)      for a Prefix (and ImplementationSpecific) path
//   Host(`shop.example`) && Path(`/healthz`)        for an Exact one
// So on one host "/api" (18 characters of path rule) is tried before "/" (15), and an Exact path
// of eight characters or more before the Prefix "/". An Exact path of seven — "/status" — writes a
// rule exactly as long as that of the Prefix "/", and a real traefik then takes either: the same
// two paths sent /status to the Exact Service in one run and to the Service of "/" in the next
// (k3s v1.34.1 with traefik 3.5.1, 22 Dec 2026). Here a tie goes to the Exact path, which is what
// the Ingress API asks for; nothing should be built on it.
function traefikRule(host, path, exact) {
  const parts = [];
  if (host) parts.push(host.startsWith("*.") ? `HostRegexp(\`^[a-zA-Z0-9-]+\\.${host.slice(2).replaceAll(".", "\\.")}$\`)` : `Host(\`${host}\`)`);
  parts.push(exact ? `Path(\`${path}\`)` : `PathPrefix(\`${path}\`)`);
  return parts.join(" && ");
}
const routePriority = (host, path, exact) => traefikRule(host, path, exact).length;

// -> the routes traefik would make, best first
export function ingressRoutes(ingresses, services) {
  const routes = [];
  const usable = (ns, backend) => {
    const svc = services.find((s) => s.metadata?.namespace === ns && s.metadata?.name === backend?.service?.name);
    if (!svc) return undefined;
    const want = backend.service.port ?? {};
    const port = (svc.spec?.ports ?? []).find((p) => (want.name ? p.name === want.name : p.port === want.number));
    return port ? { svc, port } : undefined;
  };
  for (const ing of ingresses) {
    if (ing.spec?.ingressClassName !== INGRESS_CLASS) continue;
    const ns = ing.metadata.namespace;
    const key = `${ns}/${ing.metadata.name}`;
    if (ing.spec.defaultBackend) {
      const to = usable(ns, ing.spec.defaultBackend);
      if (to) routes.push({ host: "", path: "/", exact: false, priority: -1, key, ...to });
    }
    for (const rule of ing.spec.rules ?? []) {
      for (const p of rule.http?.paths ?? []) {
        const to = usable(ns, p.backend);
        if (!to) continue;
        const exact = p.pathType === "Exact";
        const path = p.path || "/";
        routes.push({ host: (rule.host ?? "").toLowerCase(), path, exact, priority: routePriority(rule.host ?? "", path, exact), key, ...to });
      }
    }
  }
  return routes.sort((a, b) => b.priority - a.priority || Number(b.exact) - Number(a.exact) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function matchIngressRoute(routes, hostHeader, path) {
  const host = String(hostHeader ?? "").toLowerCase().replace(/:\d+$/, "");
  return routes.find((r) => {
    if (r.host) {
      if (r.host.startsWith("*.")) {
        const tail = r.host.slice(1);
        if (!host.endsWith(tail) || host.slice(0, -tail.length).includes(".") || host.length === tail.length) return false;
      } else if (r.host !== host) return false;
    }
    return r.exact ? path === r.path : path.startsWith(r.path);
  });
}

export class TraefikImage extends BaseImage {
  static imageName = TRAEFIK_IMAGE;
  static imageVersion = TRAEFIK_VERSION;

  async exec(ctx) {
    const answer = (status, text) => ({ status, header: { "content-type": ["text/plain; charset=utf-8"] }, body: text });
    ctx.listenHttp(8000, async (_c, req) => {
      const hostHeader = req.host || req.header?.Host?.[0] || req.header?.host?.[0] || "";
      const path = req.url?.pathname ?? "/";
      const ingresses = [...(ingressStores.get(ctx.runtime?.network)?.values() ?? [])];
      const services = (await ctx.api.corev1.listServiceForAllNamespaces()).items ?? [];
      const route = matchIngressRoute(ingressRoutes(ingresses, services), hostHeader, path);
      if (!route) return answer(404, "404 page not found\n");
      const client = callerOf(ctx, req) ?? "";
      const agent = req.header?.["User-Agent"]?.[0] ?? req.header?.["user-agent"]?.[0] ?? "";
      try {
        const res = await ctx.fetch(`http://${route.svc.spec.clusterIP}:${route.port.port}${path}${req.url?.search ?? ""}`, {
          headers: { Host: hostHeader, "User-Agent": agent, "X-Forwarded-For": client, "X-Forwarded-Host": hostHeader, "X-Forwarded-Proto": "http" },
        });
        return { status: res.status, header: res.header ?? { "content-type": ["text/html"] }, body: res.body ?? "" };
      } catch {
        // no pod of the Service is ready
        return answer(503, "no available server\n");
      }
    });
    return await ctx.waitUntilKilled();
  }
}

export const NGINX_VERSIONS = ["1.25", "1.26", "1.27"];

export function courseImages() {
  return [...NGINX_VERSIONS.map(nginxImage), StressImage, StressNgImage, BusyBox, TraefikImage];
}
