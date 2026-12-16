// Level 2 "Deployments and ReplicaSets" of the Kubernetes course, checked against what a real
// cluster printed: kubectl on k3s v1.34.1 (rancher/k3s:v1.34.1-k3s1), captured on 16 Dec 2026.
// Pod-template hashes, pod suffixes and ages differ between a real cluster and the simulator,
// so those parts are matched loosely; everything else is the real text.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";

const BAD = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
      - name: nginx
        image: nginx:1.25
`;

let sim;
before(async () => {
  sim = await createSimulation({ files: { "bad.yaml": BAD } });
});
after(() => sim.close());
const run = (line) => sim.run(line);
const H = "[a-z0-9]{8,10}";
const S = "[a-z0-9]{5}";

test("create deployment: required image, AlreadyExists in kubectl's own words", async () => {
  assert.equal((await run("kubectl create deployment web")).stderr, 'error: required flag(s) "image" not set\n');
  assert.equal((await run("kubectl create deployment web --image=nginx:1.25")).stdout, "deployment.apps/web created\n");
  assert.match((await run("kubectl get pods")).stdout, new RegExp(`\\nweb-${H}-${S} +0/1 +ContainerCreating +0 +0s\\n$`));
  await sim.advance(30000);
  assert.equal((await run("kubectl create deployment web --image=nginx:1.25")).stderr, 'error: failed to create deployment: deployments.apps "web" already exists\n');
});

test("get deploy / rs after 30 s", async () => {
  assert.equal((await run("kubectl get deploy -o wide")).stdout,
    "NAME   READY   UP-TO-DATE   AVAILABLE   AGE   CONTAINERS   IMAGES       SELECTOR\nweb    1/1     1            1           30s   nginx        nginx:1.25   app=web\n");
  assert.match((await run("kubectl get rs")).stdout, new RegExp(`^NAME +DESIRED +CURRENT +READY +AGE\\nweb-${H} +1 +1 +1 +30s\\n$`));
  assert.match((await run("kubectl get pods --show-labels")).stdout, new RegExp(`\\nweb-(${H})-${S} +1/1 +Running +0 +30s +app=web,pod-template-hash=\\1\\n$`));
});

test("describe deployment carries the revision; describe rs is the real describer", async () => {
  assert.match((await run("kubectl describe deployment web")).stdout, /\nAnnotations: +deployment\.kubernetes\.io\/revision: 1\n/);
  const rs = (await run("kubectl get rs -o name")).stdout.trim();
  const d = (await run(`kubectl describe ${rs}`)).stdout;
  for (const line of [
    /^Name: {11}web-[a-z0-9]+\nNamespace: {6}default\nSelector: {7}app=web,pod-template-hash=[a-z0-9]+\nLabels: {9}app=web\n {16}pod-template-hash=[a-z0-9]+\n/,
    /\nAnnotations: {4}deployment\.kubernetes\.io\/desired-replicas: 1\n {16}deployment\.kubernetes\.io\/max-replicas: 2\n {16}deployment\.kubernetes\.io\/revision: 1\n/,
    /\nControlled By: {2}Deployment\/web\nReplicas: {7}1 current \/ 1 desired\nPods Status: {4}1 Running \/ 0 Waiting \/ 0 Succeeded \/ 0 Failed\nPod Template:\n/,
    /\n {2}Normal {2}SuccessfulCreate {2}\d+s {3}replicaset-controller {2}Created pod: web-[a-z0-9]+-[a-z0-9]{5}\n$/,
  ]) assert.match(d, line);
});

test("scale: pods appear and terminate at once; rollout status; zero", async () => {
  assert.equal((await run("kubectl scale deployment web --replicas=3")).stdout, "deployment.apps/web scaled\n");
  const pods = (await run("kubectl get pods")).stdout;
  assert.equal((pods.match(/ContainerCreating/g) || []).length, 2, pods);
  assert.match((await run("kubectl get deploy")).stdout, /\nweb +1\/3 +3 +1 +\d+s\n$/);
  assert.match((await run("kubectl rollout status deployment web")).stdout, /^Waiting for deployment "web" rollout to finish: 1 of 3 updated replicas are available\.\.\.\n(.*\n)*deployment "web" successfully rolled out\n$/);
  await run("kubectl scale deploy/web --replicas=1");
  assert.equal(((await run("kubectl get pods")).stdout.match(/Terminating/g) || []).length, 2);
  await sim.advance(40000);
  await run("kubectl scale deployment web --replicas=0");
  assert.match((await run("kubectl get deploy")).stdout, /\nweb +0\/0 +0 +0 +\d+s\n$/);
  assert.match((await run("kubectl get rs")).stdout, /\nweb-[a-z0-9]+ +0 +0 +0 +\d+s\n$/);
});

test("scale errors", async () => {
  assert.equal((await run("kubectl scale deployment nope --replicas=2")).stderr, 'error: no objects passed to scale deployments.apps "nope" not found\n');
  assert.equal((await run("kubectl scale deployment web")).stderr, 'error: required flag(s) "replicas" not set\n');
});

test("a deleted ReplicaSet is remade at once; a deleted Deployment takes its ReplicaSet with it", async () => {
  await run("kubectl scale --replicas=2 deployment/web");
  await sim.advance(30000);
  const rs = (await run("kubectl get rs -o name")).stdout.trim();
  assert.match((await run(`kubectl delete ${rs}`)).stdout, /^replicaset\.apps "web-[a-z0-9]+" deleted from default namespace\n$/);
  // k3s: web-7f8f9d5f9d   2         2         0       1s
  assert.match((await run("kubectl get rs")).stdout, /\nweb-[a-z0-9]+ +2 +2 +0 +[01]s\n$/);
  await sim.advance(30000);
  assert.equal((await run("kubectl delete deployment web")).stdout, 'deployment.apps "web" deleted from default namespace\n');
  // kubectl says so on stderr
  assert.equal((await run("kubectl get rs")).stderr, "No resources found in default namespace.\n");
});

test("selector that does not match the template: v1.34 prints the labels as JSON", async () => {
  assert.equal((await run("kubectl apply -f bad.yaml")).stderr,
    'The Deployment "web" is invalid: spec.template.metadata.labels: Invalid value: {"app":"api"}: `selector` does not match template `labels`\n');
});
