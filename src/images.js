// Small simulated images that a Kubernetes course reaches for first.
// Webernetes runs no real images; these imitate what a learner sees from the
// real ones: what they log, which port they listen on, how they exit.

import { BaseImage } from "@ngrok/webernetes";
import { markOOMKilled } from "./oom.js";

const NGINX_PAGE = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and
working. Further configuration is required.</p>
</body>
</html>
`;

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

export function nginxImage(version) {
  const release = NGINX_RELEASES[version] ?? version;
  return class NginxImage extends BaseImage {
    static imageName = "nginx";
    static imageVersion = version;
    defaultCommand = ["nginx", "-g", "daemon off;"];

    async exec(ctx, argv) {
      if (argv[0] === "nginx" && argv[1] === "-v" && argv.length === 2) {
        ctx.writeStderr(`nginx version: nginx/${release}\n`);
        return 0;
      }
      if (argv[0] === "cat" && argv[1] === "/etc/hostname" && argv.length === 2) {
        ctx.writeStdout(`${ctx.pod?.name ?? ""}\n`);
        return 0;
      }
      if (argv[0] !== "nginx") return super.exec(ctx, argv);
      const t = nginxTime(nowMs(ctx));
      ctx.writeStdout(
        "/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration\n" +
          "/docker-entrypoint.sh: Configuration complete; ready for start up\n",
      );
      ctx.writeStderr(
        `${t} [notice] 1#1: nginx/${release}\n` + `${t} [notice] 1#1: start worker processes\n`,
      );
      ctx.listenHttp(80, async (_c, req) => {
        const path = req.url?.pathname ?? "/";
        const ok = path === "/" || path === "/index.html";
        const status = ok ? 200 : 404;
        const body = ok ? NGINX_PAGE : "<html><body><h1>404 Not Found</h1></body></html>\n";
        const ua = req.header?.["user-agent"]?.[0] ?? req.header?.["User-Agent"]?.[0] ?? "-";
        ctx.writeStdout(
          `${ctx.pod?.ip ?? "-"} - - [${accessTime(nowMs(ctx))}] "${req.method} ${path} HTTP/1.1" ${status} ${body.length} "-" "${ua}" "-"\n`,
        );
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

export const NGINX_VERSIONS = ["1.25", "1.26", "1.27"];

export function courseImages() {
  return [...NGINX_VERSIONS.map(nginxImage), StressImage];
}
