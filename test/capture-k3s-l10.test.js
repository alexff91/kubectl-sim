// Level 10, the final level of the Kubernetes course (CrashLoopBackOff and OOMKilled: describe,
// logs --previous, events), checked against what a real cluster printed: kubectl on k3s v1.34.1,
// one scripted run on 26 Dec 2026 (114 steps). The real answers are in capture-k3s-l10.real.js,
// verbatim; here every step is replayed on the simulator and each answer compared. Names, hashes,
// addresses, ages and dates differ between any two clusters and are matched loosely.
// The answers that differ for a known reason are listed in KNOWN, with the reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";
import { RUN } from "./capture-k3s-l10.real.js";

const norm = (s) =>
  s
    .replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, "IP")
    .replace(/\b(api)-[a-z0-9]{8,10}-[a-z0-9]{5}\b/g, "$1-HASH-XXXXX")
    .replace(/\b(api)-[a-z0-9]{8,10}\b/g, "$1-HASH")
    .replace(/\b\d+(m\d+s|s|m|h)\b/g, "AGE")
    .replace(/\(x\d+ over AGE\)/g, "(xN over AGE)")
    .replace(/_default\([a-z0-9-]+\)/g, "_default(UID)")
    .replace(/(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d\d \w{3} \d{4} \d\d:\d\d:\d\d \+0000/g, "DATE")
    .replace(/[ \t]+/g, " ")
    .replace(/ +\n/g, "\n")
    .trim();

// the line and how many times it came before -> why the simulator answers differently
const KNOWN = {
  "version #1": "the simulator names itself",
  "get pods #1": "three seconds in, the real node was still pulling busybox; the simulator's container had already crashed once",
  "describe pod api #1": "the real node had no service-account volume mounted here, no tolerations and its own node name and container ids; the simulator prints none of these (see README); the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "logs api --previous --timestamps #1": "the simulator's clock writes milliseconds; a real runtime nanoseconds, and a later date",
  "apply -f fixed.yaml #1": "a real kubectl prints the whole spec diff after the refusal; the simulator prints the first line only",
  "get pods #6": "a real kubectl get pod shows OOMKilled or CrashLoopBackOff for hog depending on the moment it is asked",
  "get pods -o custom-columns=NAME:.metadata.name,RESTARTS:.status.containerStatuses[0].restartCount,REASON:.status.containerStatuses[0].state.terminated.reason,CODE:.status.containerStatuses[0].state.terminated.exitCode #1": "the same moment: hog was between two tries on the real node, Terminated rather than Waiting",
  "describe pod once #1": "the real node had no service-account volume mounted here, no tolerations and its own node name and container ids; the simulator prints none of these (see README); the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "describe pod hog #1": "the real node had no service-account volume mounted here, no tolerations and its own node name and container ids; the simulator prints none of these (see README); the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start; and the same moment as above",
  "describe pod job2 #1": "the real node had no service-account volume mounted here, no tolerations and its own node name and container ids; the simulator prints none of these (see README); the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "logs hog --previous #1": "the real runtime had already removed the log of the killed container (unable to retrieve container logs); the simulator keeps stress-ng's first lines",
  "get events #1": "a real cluster also lists its node's own events (Starting kubelet, NodeReady \u2026); the simulator's nodes write none; the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "get events --field-selector type=Warning #1": "after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one",
  "get events --field-selector involvedObject.name=web #1": "after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one; the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "get events --field-selector involvedObject.name=web,type=Warning #1": "after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one",
  "get events --field-selector reason=BackOff #1": "after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one",
  "get events --sort-by=.lastTimestamp #1": "a real scheduler writes Scheduled through the newer events API, with no lastTimestamp, so they sort first; a real cluster also lists its node's own events (Starting kubelet, NodeReady \u2026); the simulator's nodes write none",
  "get events --sort-by=.metadata.creationTimestamp #1": "a real cluster also lists its node's own events (Starting kubelet, NodeReady \u2026); the simulator's nodes write none; the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "get events -o custom-columns=REASON:.reason,COUNT:.count,OBJECT:.involvedObject.name #1": "a real Scheduled event has no count (<none>); a real cluster also lists its node's own events (Starting kubelet, NodeReady \u2026); the simulator's nodes write none",
  "events #1": "a real cluster also lists its node's own events (Starting kubelet, NodeReady \u2026); the simulator's nodes write none; the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "events --for pod/web #1": "after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one; the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "events --types=Warning #1": "events last seen in the same second come in another order; after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one",
  "describe pod web #1": "the real node had no service-account volume mounted here, no tolerations and its own node name and container ids; the simulator prints none of these (see README); the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start; after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one",
  "logs web --previous --tail=3 #1": "nginx's own shutdown lines (worker process exited, exit) are not written by the simulator's nginx",
  "get events --field-selector involvedObject.name=api #1": "the real node pulled the image on first use (Pulling, Successfully pulled \u2026 Image size); the simulator's images are present from the start",
  "get pods #9": "the pods' and ReplicaSets' names end in random hashes, so the rows are sorted differently",
  "get rs #1": "the pods' and ReplicaSets' names end in random hashes, so the rows are sorted differently",
  "get pods -l app=api -o custom-columns=NAME:.metadata.name,STATUS:.status.containerStatuses[0].state.waiting.reason,RESTARTS:.status.containerStatuses[0].restartCount #1": "the pods' and ReplicaSets' names end in random hashes, so the rows are sorted differently",
  "logs -l app=api --tail=1 #1": "kubectl logs with a label selector is not in the simulator",
  "logs -l app=api --previous --tail=2 #1": "kubectl logs with a label selector is not in the simulator",
  "get events --field-selector type=Warning #2": "the pods' and ReplicaSets' names end in random hashes, so the rows are sorted differently; after a kill by its liveness probe the simulator writes a BackOff event for nginx; in this run the real kubelet restarted it without one",
  "get rs #2": "the pods' and ReplicaSets' names end in random hashes, so the rows are sorted differently",
};

// a shell's words: quotes join and are removed, `jsonpath='{.a}'` is one word
function words(line) {
  const out = [];
  let cur = "", has = false, q = null;
  for (const c of line) {
    if (q) { if (c === q) q = null; else cur += c; }
    else if (c === "'" || c === '"') { q = c; has = true; }
    else if (c === " ") { if (has || cur) out.push(cur); cur = ""; has = false; }
    else cur += c;
  }
  if (has || cur) out.push(cur);
  return out;
}

async function replay() {
  const sim = await createSimulation();
  const results = [];
  const seen = {};
  for (const step of RUN) {
    if (step.file) await sim.fs.writeFile(step.file, step.text);
    else if (step.wait) await sim.advance(step.wait);
    else {
      const argv = words(step.line);
      const r = await sim.run(argv);
      const got = (r.parts ? r.parts.map((p) => p.text).join("") : r.stdout + r.stderr).replace(/\n$/, "");
      const n = (seen[step.line] = (seen[step.line] ?? 0) + 1);
      results.push({ key: `${step.line} #${n}`, step, got, code: r.code });
    }
  }
  sim.close?.();
  return results;
}

test("every kubectl answer of the Level 10 run as on k3s v1.34.1, or a known reason", async () => {
  const results = await replay();
  const wrong = [];
  for (const { key, step, got, code } of results) {
    if (KNOWN[key]) continue;
    if (norm(got) !== norm(step.real) || (step.rc !== null && code !== step.rc)) wrong.push(`${key}\n--- real (rc=${step.rc})\n${step.real}\n--- sim (rc=${code})\n${got}`);
  }
  if (process.env.LIST_WRONG) console.log(wrong.map((w) => w.split("\n")[0]).join("\n"));
  assert.equal(wrong.length, 0, wrong.slice(0, 3).join("\n\n"));
});

test("a shell line with ; and exit 1 crashes: Error, exit code 1, CrashLoopBackOff, and its log under --previous", async () => {
  const sim = await createSimulation();
  await sim.fs.writeFile("api.yaml", RUN.find((s) => s.file === "api.yaml").text);
  await sim.run("kubectl apply -f api.yaml");
  await sim.advance(60_000);
  const last = await sim.run(["get", "pod", "api", "-o", "jsonpath={.status.containerStatuses[0].lastState.terminated.reason} {.status.containerStatuses[0].lastState.terminated.exitCode}"]);
  assert.equal(last.stdout, "Error 1");
  assert.equal((await sim.run("kubectl logs api --previous")).stdout, "starting api\nDATABASE_URL is not set\n");
  const msg = await sim.run(["get", "pod", "api", "-o", "jsonpath={.status.containerStatuses[0].state.waiting.message}"]);
  assert.match(msg.stdout, /^back-off (10|20|40)s restarting failed container=api /);
  sim.close?.();
});

test("apply after rollout undo: the same file is configured again and rolls out as a new revision", async () => {
  const sim = await createSimulation();
  for (const f of ["deploy.yaml", "v2.yaml"]) await sim.fs.writeFile(f, RUN.find((s) => s.file === f).text);
  await sim.run("kubectl apply -f deploy.yaml");
  await sim.advance(20_000);
  await sim.run("kubectl apply -f v2.yaml");
  await sim.advance(60_000);
  await sim.run("kubectl rollout undo deployment/api");
  await sim.advance(40_000);
  assert.equal((await sim.run("kubectl apply -f v2.yaml")).stdout, "deployment.apps/api configured\n");
  await sim.advance(5_000);
  const h = (await sim.run("kubectl rollout history deployment/api")).stdout;
  assert.deepEqual(h.split("\n").slice(2).filter(Boolean).map((l) => l.split(/\s+/)[0]), ["3", "4"]);
  sim.close?.();
});

test("kubectl events --for and --types, and an HTTP probe's error with the request first", async () => {
  const sim = await createSimulation();
  await sim.fs.writeFile("probe.yaml", RUN.find((s) => s.file === "probe.yaml").text);
  await sim.run("kubectl apply -f probe.yaml");
  await sim.advance(60_000);
  const ev = await sim.run("kubectl events --for pod/web --types=Warning");
  assert.match(ev.stdout, /^LAST SEEN\s+TYPE\s+REASON\s+OBJECT\s+MESSAGE\n/);
  assert.match(ev.stdout, /Warning\s+Unhealthy\s+Pod\/web\s+Liveness probe failed: Get "http:\/\/[\d.]+:8080\/": dial tcp [\d.]+:8080: connect: connection refused/);
  assert.match(ev.stdout, /\(x\d+ over \d+s\)/);
  sim.close?.();
});
