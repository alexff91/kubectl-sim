import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "../src/index.js";

let sim;
before(async () => {
  sim = await createSimulation();
  await sim.run("kubectl create deployment web --image=nginx:1.25 --replicas=3");
  await sim.advance(5000);
});
after(() => sim.close());

test("rollout status after set image prints kubectl's progress lines", async () => {
  assert.equal((await sim.run("kubectl set image deployment/web nginx=nginx:1.26")).stdout, "deployment.apps/web image updated\n");
  const r = await sim.run("kubectl rollout status deployment/web");
  assert.equal(r.code, 0);
  const lines = r.stdout.trimEnd().split("\n");
  assert.equal(lines.at(-1), 'deployment "web" successfully rolled out');
  for (const l of lines.slice(0, -1)) {
    assert.match(l, /^(Waiting for deployment spec update to be observed\.\.\.|Waiting for deployment "web" rollout to finish: (\d+ out of 3 new replicas have been updated|\d+ old replicas are pending termination|\d+ of 3 updated replicas are available)\.\.\.)$/);
  }
  assert.match((await sim.run("kubectl get deploy web -o wide")).stdout, /\nweb +3\/3 +3 +3 +\S+ +nginx +nginx:1\.26 +app=web\n/);
});

test("rollout history lists revisions", async () => {
  const r = await sim.run("kubectl rollout history deployment/web");
  assert.equal(r.stdout, "deployment.apps/web \nREVISION  CHANGE-CAUSE\n1         <none>\n2         <none>\n\n");
  const one = await sim.run("kubectl rollout history deployment/web --revision=1");
  assert.match(one.stdout, /^deployment\.apps\/web with revision #1\nPod Template:\n  Labels:\s+app=web\n\s+pod-template-hash=\w+\n  Containers:\n   nginx:\n    Image:\s+nginx:1\.25\n/);
  assert.equal((await sim.run("kubectl rollout history deployment/web --revision=9")).stderr, "error: unable to find the specified revision\n");
});

test("rollout undo goes back to the previous template and becomes revision 3", async () => {
  assert.equal((await sim.run("kubectl rollout undo deployment/web")).stdout, "deployment.apps/web rolled back\n");
  await sim.run("kubectl rollout status deployment/web");
  assert.match((await sim.run("kubectl get deploy web -o wide")).stdout, /nginx:1\.25/);
  assert.equal((await sim.run("kubectl rollout history deploy/web")).stdout, "deployment.apps/web \nREVISION  CHANGE-CAUSE\n2         <none>\n3         <none>\n\n");
  assert.equal((await sim.run("kubectl rollout undo deployment/web --to-revision=3")).stdout, "deployment.apps/web skipped rollback (current template already matches revision 3)\n");
  assert.equal((await sim.run("kubectl rollout undo deployment/web --to-revision=7")).stderr, "error: unable to find specified revision 7 in history\n");
});

test("a bad image tag stalls the rollout; undo rescues it", async () => {
  await sim.run("kubectl set image deployment/web nginx=nginx:9.9");
  const r = await sim.run("kubectl rollout status deployment/web --timeout=60s");
  assert.equal(r.code, 1);
  assert.match(r.stdout, /Waiting for deployment "web" rollout to finish: 1 out of 3 new replicas have been updated\.\.\.\n$/);
  assert.equal(r.stderr, "error: timed out waiting for the condition\n");
  const pods = (await sim.run("kubectl get pods")).stdout;
  assert.match(pods, /(ImagePullBackOff|ErrImagePull)/);
  assert.equal((await sim.run("kubectl get deploy web")).stdout.split("\n")[1].split(/\s+/)[1], "3/3");
  await sim.run("kubectl rollout undo deployment/web");
  assert.match((await sim.run("kubectl rollout status deployment/web")).stdout, /successfully rolled out\n$/);
  await sim.advance(40_000);
  assert.doesNotMatch((await sim.run("kubectl get pods")).stdout, /ImagePull|ErrImage/);
});

test("rollout restart replaces the pods", async () => {
  const before = (await sim.run("kubectl get pods -o name")).stdout;
  assert.equal((await sim.run("kubectl rollout restart deployment/web")).stdout, "deployment.apps/web restarted\n");
  await sim.run("kubectl rollout status deployment/web");
  await sim.advance(40_000);
  const afterNames = (await sim.run("kubectl get pods -o name")).stdout;
  assert.notEqual(afterNames, before);
  assert.equal(afterNames.trim().split("\n").length, 3);
});

test("rollout on a pod is refused like kubectl does", async () => {
  await sim.run("kubectl run solo --image=nginx:1.27");
  assert.equal((await sim.run("kubectl rollout status pod/solo")).stderr, 'error: no status viewer has been implemented for "pod"\n');
});
