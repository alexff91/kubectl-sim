// Port of HumanDuration from k8s.io/apimachinery/pkg/util/duration/duration.go,
// used by kubectl for every AGE column (translateTimestampSince).
// duration.go: Copyright The Kubernetes Authors, Apache-2.0 (see NOTICE).

export function humanDuration(ms) {
  const seconds = Math.trunc(ms / 1000);
  if (seconds < -1) return "<invalid>";
  if (seconds < 0) return "0s";
  if (seconds < 60 * 2) return `${seconds}s`;
  const minutes = Math.trunc(ms / 60000);
  if (minutes < 10) {
    const s = seconds % 60;
    return s === 0 ? `${minutes}m` : `${minutes}m${s}s`;
  }
  if (minutes < 60 * 3) return `${minutes}m`;
  const hours = Math.trunc(ms / 3600000);
  if (hours < 8) {
    const m = minutes % 60;
    return m === 0 ? `${hours}h` : `${hours}h${m}m`;
  }
  if (hours < 48) return `${hours}h`;
  if (hours < 24 * 8) {
    const h = hours % 24;
    return h === 0 ? `${Math.trunc(hours / 24)}d` : `${Math.trunc(hours / 24)}d${h}h`;
  }
  if (hours < 24 * 365 * 2) return `${Math.trunc(hours / 24)}d`;
  if (hours < 24 * 365 * 8) {
    const dy = Math.trunc(hours / 24) % 365;
    const y = Math.trunc(hours / 24 / 365);
    return dy === 0 ? `${y}y` : `${y}y${dy}d`;
  }
  return `${Math.trunc(hours / 24 / 365)}y`;
}

// translateTimestampSince from kubernetes pkg/printers/internalversion/printers.go.
export function since(timestamp, nowMs) {
  if (!timestamp) return "<unknown>";
  const t = timestamp instanceof Date ? timestamp.getTime() : typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
  if (!Number.isFinite(t)) return "<unknown>";
  return humanDuration(nowMs - t);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Go's time.RFC1123Z layout, always in UTC so output does not depend on the
// machine's time zone (real kubectl uses the local zone).
export function rfc1123z(timestamp) {
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  const p = (n) => String(n).padStart(2, "0");
  return `${DAYS[d.getUTCDay()]}, ${p(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
}

// metav1.Time serialises as RFC 3339 with second precision.
export function rfc3339(timestamp) {
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}
