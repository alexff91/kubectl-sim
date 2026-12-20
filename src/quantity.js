// Resource quantities ("100m", "0.1", "128Mi", "1G") as the API server and kubectl treat them:
// what parses, what is stored, how sums and percentages are printed. Checked against k3s v1.34.1,
// 20 Dec 2026 (pods with requests and limits, `kubectl describe node`).

// The API server's own expression, quoted in its error message.
export const QUANTITY_RE = /^([+-]?[0-9.]+)([eEinumkKMGTP]*[-+]?[0-9]*)$/;
export const QUANTITY_ERROR = "quantities must match the regular expression '^([+-]?[0-9.]+)([eEinumkKMGTP]*[-+]?[0-9]*)$'";

const BINARY = { Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4, Pi: 1024 ** 5, Ei: 1024 ** 6 };
const DECIMAL = { n: 1e-9, u: 1e-6, m: 1e-3, "": 1, k: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, E: 1e18 };

// undefined = fine; otherwise the text of the API server's refusal.
export function quantityError(q) {
  const s = String(q);
  const m = QUANTITY_RE.exec(s);
  if (!m || !/[0-9]/.test(m[1]) || (m[1].match(/\./g) ?? []).length > 1) return QUANTITY_ERROR;
  const suf = m[2];
  if (suf in BINARY || suf in DECIMAL || /^[eE][-+]?[0-9]+$/.test(suf)) return undefined;
  // resource.ErrSuffix (apimachinery); not seen in a capture, the suffixes above are
  return "unable to parse quantity's suffix";
}

// The value in base units (cores, bytes); undefined if it does not parse.
export function quantityValue(q) {
  if (q === undefined || q === null || q === "") return undefined;
  const s = String(q).trim();
  if (quantityError(s)) return undefined;
  const m = QUANTITY_RE.exec(s);
  const n = Number(m[1]);
  const suf = m[2];
  if (suf in BINARY) return n * BINARY[suf];
  if (suf in DECIMAL) return n * DECIMAL[suf];
  return n * 10 ** Number(suf.slice(1));
}

// CPU in whole millicores, rounded up as Quantity.MilliValue does.
export function milliCpu(q) {
  const v = quantityValue(q);
  return v === undefined ? 0 : Math.ceil(v * 1000 - 1e-9);
}

export function memoryBytes(q) {
  const v = quantityValue(q);
  return v === undefined ? 0 : Math.ceil(v - 1e-9);
}

// A sum of CPU, as `describe node` prints it: 900m, 3, 1500m.
export function formatCpu(milli) {
  if (milli === 0) return "0";
  return milli % 1000 === 0 ? String(milli / 1000) : `${milli}m`;
}

// A sum of memory, as `describe node` prints it: the largest binary suffix that leaves a whole
// number (2634Mi, 1Gi, 1114184Ki), or plain bytes (2654652928).
export function formatBinary(bytes) {
  if (bytes === 0) return "0";
  const order = ["", "Ki", "Mi", "Gi", "Ti", "Pi", "Ei"];
  let i = 0;
  let n = bytes;
  while (i < order.length - 1 && n % 1024 === 0) {
    n /= 1024;
    i++;
  }
  return `${n}${order[i]}`;
}

// What a container asks for and may use, in millicores and bytes. A limit without a request is
// its own request (the API server writes it in, see defaults.js).
export function containerResources(c) {
  const lim = c?.resources?.limits ?? {};
  const req = { ...lim, ...(c?.resources?.requests ?? {}) };
  return {
    cpuRequest: milliCpu(req.cpu),
    cpuLimit: milliCpu(lim.cpu),
    memoryRequest: memoryBytes(req.memory),
    memoryLimit: memoryBytes(lim.memory),
  };
}

export function podResources(pod) {
  const sum = { cpuRequest: 0, cpuLimit: 0, memoryRequest: 0, memoryLimit: 0 };
  for (const c of pod?.spec?.containers ?? []) {
    const r = containerResources(c);
    for (const k of Object.keys(sum)) sum[k] += r[k];
  }
  return sum;
}
