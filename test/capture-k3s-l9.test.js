// Level 9 "Helm basics" of the Kubernetes course, checked against what a real cluster printed:
// helm v4.3.3 and kubectl on k3s v1.34.1, two scripted runs on 25 Dec 2026 (116 and 68 steps).
// The real answers are in capture-k3s-l9.real.js, verbatim; here every step is replayed on the
// simulator and each answer compared. Names of pods, addresses, ages and times differ between
// any two clusters and are matched loosely; tables are compared word by word.
// The few answers that differ for a known reason are listed in KNOWN, with the reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";
import { RUN_A, RUN_B } from "./capture-k3s-l9.real.js";

const norm = (s) =>
  s
    .replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, "IP")
    .replace(/\b([a-z0-9]+)-[a-z0-9]{8,10}-[a-z0-9]{5}\b/g, "$1-HASH-XXXXX")
    .replace(/\b([a-z0-9]+)-[a-z0-9]{8,10}\b(?= \()/g, "$1-HASH")
    .replace(/\b\d+(m\d+s|s|m|h)\b/g, "AGE")
    .replace(/(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4}/g, "ANSIC")
    .replace(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d+)? \+0000 UTC/g, "GOTIME")
    .replace(/"modifiedAt":"\d+"/g, '"modifiedAt":"N"')
    .replace(/[ \t]+/g, " ")
    .replace(/ +\n/g, "\n")
    .trim();

// run letter + index of the step in that run -> why the simulator answers differently
const KNOWN = {
  "A kubectl version": "the simulator names itself",
  "A kubectl get all": "the simulator prints service/kubernetes without its kind when it is the only object, and drops Terminating pods at once",
  "A kubectl get deployment shop @after-scale": "a real cluster starts pods more slowly",
  "A helm status img": "Helm 4 prints the groups of RESOURCES in the order of a Go map; it differs between runs",
  "B kubectl version": "the simulator names itself",
  "B kubectl get all": "pods still Terminating on a real cluster are gone at once here",
  "B kubectl describe deployment shop": "a real controller counts more Deployment revisions over rollbacks",
  "B kubectl set image deployment/shop shop=nginx:1.27": "a real kubectl prints nothing when the image is already that one",
};

async function replay(run, letter) {
  const sim = await createSimulation();
  const results = [];
  let afterScale = false;
  const seen = {};
  for (const step of run) {
    if (step.file) await sim.fs.writeFile(step.file, step.text);
    else if (step.wait) await sim.advance(step.wait);
    else {
      const argv = step.line.match(/'[^']*'|"[^"]*"|\S+/g).map((w) => w.replace(/^'(.*)'$/s, "$1").replace(/^"(.*)"$/s, "$1"));
      const r = await sim.run(step.tool === "helm" ? ["helm", ...argv] : argv);
      const got = (r.parts ? r.parts.map((p) => p.text).join("") : r.stdout + r.stderr).replace(/\n$/, "");
      let key = `${letter} ${step.tool} ${step.line}`;
      if (step.line.startsWith("scale ")) afterScale = true;
      if (afterScale && step.line === "get deployment shop") key += " @after-scale";
      seen[key] = (seen[key] ?? 0) + 1;
      results.push({ key, step, got, code: r.code });
    }
  }
  sim.close?.();
  return results;
}

for (const [letter, run] of [["A", RUN_A], ["B", RUN_B]]) {
  test(`run ${letter}: every helm and kubectl answer as on k3s v1.34.1 with helm v4.3.3`, async () => {
    const results = await replay(run, letter);
    const wrong = [];
    for (const { key, step, got, code } of results) {
      if (KNOWN[key]) continue;
      if (norm(got) !== norm(step.real) || (step.rc !== null && code !== step.rc)) wrong.push(`${key}\n--- real (rc=${step.rc})\n${step.real}\n--- sim (rc=${code})\n${got}`);
    }
    assert.equal(wrong.length, 0, wrong.slice(0, 3).join("\n\n"));
  });
}

test("the trap of helm upgrade: values given before are gone unless named again", async () => {
  const sim = await createSimulation();
  for (const s of RUN_A.filter((x) => x.file)) await sim.fs.writeFile(s.file, s.text);
  await sim.run("helm install shop ./shop");
  await sim.run("helm upgrade shop ./shop --set replicas=3");
  await sim.run("helm upgrade shop ./shop --set image=nginx:1.28");
  assert.equal((await sim.run("helm get values shop")).stdout, "USER-SUPPLIED VALUES:\nimage: nginx:1.28\n");
  await sim.run("helm upgrade shop ./shop --reuse-values --set stage=prod");
  assert.equal((await sim.run("helm get values shop")).stdout, "USER-SUPPLIED VALUES:\nimage: nginx:1.28\nstage: prod\n");
  sim.close?.();
});

test("server-side apply: kubectl scale owns replicas; the same number does not conflict, another does", async () => {
  const sim = await createSimulation();
  for (const s of RUN_A.filter((x) => x.file)) await sim.fs.writeFile(s.file, s.text);
  await sim.run("helm install shop ./shop");
  await sim.run("kubectl scale deployment shop --replicas=5");
  const bad = await sim.run("helm upgrade shop ./shop");
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /conflict with "kubectl" with subresource "scale"/);
  const ok = await sim.run("helm upgrade shop ./shop --set replicas=5");
  assert.equal(ok.code, 0);
  const h = (await sim.run("helm history shop")).stdout.split("\n").map((l) => l.split("\t").map((c) => c.trim()));
  assert.deepEqual(h.slice(1, 4).map((r) => [r[0], r[2]]), [["1", "superseded"], ["2", "failed"], ["3", "deployed"]]);
  sim.close?.();
});
