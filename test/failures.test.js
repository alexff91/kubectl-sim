// The final level of the course: CrashLoopBackOff and OOMKilled, read with
// describe, logs --previous and events.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation, BaseImageForTests } from "./fixtures.js";

// The memory exercise from the Kubernetes docs ("Assign Memory Resources to
// Containers and Pods"), unchanged.
const MEMORY_DEMO_2 = `apiVersion: v1
kind: Pod
metadata:
  name: memory-demo-2
  namespace: mem-example
spec:
  containers:
  - name: memory-demo-2-ctr
    image: polinux/stress
    resources:
      requests:
        memory: "50Mi"
      limits:
        memory: "100Mi"
    command: ["stress"]
    args: ["--vm", "1", "--vm-bytes", "250M", "--vm-hang", "1"]
`;

let sim;
before(async () => {
  sim = await createSimulation({ files: { "memory-request-limit-2.yaml": MEMORY_DEMO_2 }, images: [BaseImageForTests] });
  await sim.run("kubectl create namespace mem-example");
  await sim.run("kubectl apply -f memory-request-limit-2.yaml");
  await sim.run("kubectl run crashy --image=example/crashy:1.0");
  await sim.run("kubectl run typo --image=nginx:1.2.3");
  await sim.run("kubectl run fine --image=polinux/stress -- --vm 1 --vm-bytes 10M");
  await sim.advance(90_000);
});
after(() => sim.close());

test("OOMKilled: the docs' memory-demo-2 is killed and restarts into CrashLoopBackOff", async () => {
  const get = await sim.run("kubectl get pod memory-demo-2 -n mem-example");
  assert.match(get.stdout, /\nmemory-demo-2 +0\/1 +(CrashLoopBackOff|OOMKilled) +\d+ \(\d+s ago\) +\d+s\n/);
  const d = (await sim.run("kubectl describe pod memory-demo-2 -n mem-example")).stdout;
  assert.match(d, /\n    Last State: +Terminated\n      Reason: +OOMKilled\n      Exit Code: +137\n/);
  assert.match(d, /\n    Limits:\n      memory: +100Mi\n    Requests:\n      memory: +50Mi\n/);
  assert.match(d, /\nQoS Class: +Burstable\n/);
  assert.match(d, /Warning +BackOff +\S+ \(x\d+ over \S+\) +kubelet +Back-off restarting failed container memory-demo-2-ctr/);
  const prev = await sim.run("kubectl logs memory-demo-2 -n mem-example --previous");
  assert.equal(prev.stdout, "stress: info: [1] dispatching hogs: 0 cpu, 0 io, 1 vm, 0 hdd\n");
  const y = await sim.run("kubectl get pod memory-demo-2 -n mem-example -o yaml");
  assert.match(y.stdout, /\n    lastState:\n      terminated:\n        containerID: simulator:\/\/\S+\n        exitCode: 137\n        finishedAt: "[^"]+"\n        reason: OOMKilled\n/);
});

test("within the limit stress keeps running", async () => {
  assert.match((await sim.run("kubectl get pod fine")).stdout, /\nfine +1\/1 +Running +0 /);
});

test("CrashLoopBackOff: restarts with back-off, last exit code, logs of the last run", async () => {
  const get = await sim.run("kubectl get pod crashy");
  const m = /\ncrashy +0\/1 +(CrashLoopBackOff|Error) +(\d+) \(\d+s ago\) /.exec(get.stdout);
  assert.ok(m, get.stdout);
  // back-off 10s, 20s, 40s: within 90 s there are 3-4 restarts, not dozens
  assert.ok(Number(m[2]) >= 3 && Number(m[2]) <= 5, `restarts ${m[2]}`);
  const d = (await sim.run("kubectl describe pod crashy")).stdout;
  assert.match(d, /\n    State: +Waiting\n      Reason: +CrashLoopBackOff\n    Last State: +Terminated\n      Reason: +Error\n      Exit Code: +3\n/);
  const logs = await sim.run("kubectl logs crashy");
  assert.match(logs.stdout, /^starting attempt \d+\nfatal: DATABASE_URL is not set\n$/);
  assert.equal((await sim.run("kubectl logs crashy -p")).stdout, logs.stdout);
});

test("ImagePullBackOff / ErrImagePull and the logs error for a container that never started", async () => {
  assert.match((await sim.run("kubectl get pod typo")).stdout, /\ntypo +0\/1 +(ImagePullBackOff|ErrImagePull) +0 /);
  const logs = await sim.run("kubectl logs typo");
  assert.equal(logs.code, 1);
  assert.equal(logs.stderr, 'Error from server (BadRequest): container "typo" in pod "typo" is waiting to start: trying and failing to pull image\n');
  const prev = await sim.run("kubectl logs typo --previous");
  assert.equal(prev.stderr, 'Error from server (BadRequest): previous terminated container "typo" in pod "typo" not found\n');
  const d = (await sim.run("kubectl describe pod typo")).stdout;
  assert.match(d, /Warning +Failed +\S+.* +kubelet +Failed to pull image "nginx:1\.2\.3"/);
});

test("get events lists the story, aggregated with counts", async () => {
  const r = await sim.run("kubectl get events");
  assert.match(r.stdout, /^LAST SEEN +TYPE +REASON +OBJECT +MESSAGE\n/);
  assert.match(r.stdout, /Warning +BackOff +pod\/crashy +Back-off restarting failed container crashy/);
  const wide = await sim.run("kubectl get events -o wide");
  assert.match(wide.stdout.split("\n")[0], /^LAST SEEN +TYPE +REASON +OBJECT +SUBOBJECT +SOURCE +MESSAGE +FIRST SEEN +COUNT +NAME$/);
  assert.match(wide.stdout, /BackOff +pod\/crashy +spec\.containers\{crashy\} +kubelet, node-\d +Back-off .* \d+s +[2-9] +crashy\./);
});
