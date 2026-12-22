import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "../src/index.js";

const WEB = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  labels:
    app: web
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
      - name: nginx
        image: nginx:1.25
        ports:
        - containerPort: 80
`;

let sim;
before(async () => {
  sim = await createSimulation({ files: { "web.yaml": WEB, "manifests/svc.yaml": "apiVersion: v1\nkind: Service\nmetadata:\n  name: web-svc\nspec:\n  selector:\n    app: web\n  ports:\n  - port: 8080\n    targetPort: 80\n" } });
});
after(() => sim.close());

const run = (cmd) => sim.run(cmd);

test("apply creates, then reports unchanged and configured", async () => {
  assert.deepEqual(await run("kubectl apply -f web.yaml"), { stdout: "deployment.apps/web created\n", stderr: "", code: 0 });
  assert.equal((await run("kubectl apply -f web.yaml")).stdout, "deployment.apps/web unchanged\n");
  sim.fs.writeFile("web.yaml", WEB.replace("replicas: 3", "replicas: 2"));
  assert.equal((await run("kubectl apply -f web.yaml")).stdout, "deployment.apps/web configured\n");
  sim.fs.writeFile("web.yaml", WEB);
  assert.equal((await run("apply -f web.yaml")).stdout, "deployment.apps/web configured\n");
  await sim.advance(10_000);
});

test("get pods has kubectl's columns and statuses", async () => {
  const r = await run("kubectl get pods");
  const lines = r.stdout.trimEnd().split("\n");
  assert.match(lines[0], /^NAME {2,}READY {3}STATUS {4}RESTARTS {3}AGE$/);
  assert.equal(lines.length, 4);
  for (const l of lines.slice(1)) assert.match(l, /^web-[a-z0-9]+-[a-z0-9]{5} {3}1\/1 {5}Running {3}0 {10}\d+s$/);
});

test("get pods -o wide adds IP, NODE, NOMINATED NODE, READINESS GATES", async () => {
  const r = await run("kubectl get pods -o wide");
  assert.match(r.stdout.split("\n")[0], /AGE {3}IP {2,}NODE {3,}NOMINATED NODE {3}READINESS GATES$/);
  assert.match(r.stdout, /10\.0\.\d+\.\d+ +node-\d +<none> +<none>\n/);
});

test("get deployments, replicasets, -l and --show-labels", async () => {
  const d = await run("kubectl get deploy");
  assert.match(d.stdout, /^NAME {3}READY {3}UP-TO-DATE {3}AVAILABLE {3}AGE\nweb {4}3\/3 {5}3 {12}3 {11}\d+s\n$/);
  const rs = await run("kubectl get rs -o wide");
  assert.match(rs.stdout, /^NAME +DESIRED +CURRENT +READY +AGE +CONTAINERS +IMAGES +SELECTOR\nweb-\w+ +3 +3 +3 +\d+s +nginx +nginx:1\.25 +app=web,pod-template-hash=\w+\n$/);
  const l = await run("kubectl get pods -l app=web --show-labels");
  assert.match(l.stdout.split("\n")[0], /LABELS$/);
  assert.match(l.stdout, /app=web,pod-template-hash=/);
  const none = await run("kubectl get pods -l app=nothing");
  assert.equal(none.stdout, "");
  assert.equal(none.stderr, "No resources found in default namespace.\n");
});

test("get all prints one table per kind with kind/name", async () => {
  const r = await run("kubectl get all");
  assert.match(r.stdout, /^NAME +READY +STATUS +RESTARTS +AGE\npod\/web-/);
  assert.match(r.stdout, /\n\nNAME +READY +UP-TO-DATE +AVAILABLE +AGE\ndeployment\.apps\/web +3\/3/);
  assert.match(r.stdout, /\n\nNAME +DESIRED +CURRENT +READY +AGE\nreplicaset\.apps\/web-\w+ +3 +3 +3/);
});

test("get -o yaml / json / name", async () => {
  const y = await run("kubectl get deployment web -o yaml");
  assert.match(y.stdout, /^apiVersion: apps\/v1\nkind: Deployment\nmetadata:\n/);
  assert.match(y.stdout, /\n  creationTimestamp: "\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ"\n/);
  assert.match(y.stdout, /\n      containers:\n      - image: nginx:1\.25\n/);
  assert.doesNotMatch(y.stdout, /webernetes\.ngrok\.com/);
  const j = JSON.parse((await run("kubectl get deploy web -o json")).stdout);
  assert.deepEqual(Object.keys(j).slice(0, 5), ["apiVersion", "kind", "metadata", "spec", "status"]);
  const list = JSON.parse((await run("kubectl get pods -o json")).stdout);
  assert.equal(list.kind, "List");
  assert.equal(list.items.length, 3);
  assert.match((await run("kubectl get deploy -o name")).stdout, /^deployment\.apps\/web\n$/);
});

test("get -A adds NAMESPACE and shows the control plane", async () => {
  const r = await run("kubectl get pods -A");
  assert.match(r.stdout, /^NAMESPACE +NAME +READY/);
  assert.match(r.stdout, /\nkube-system +kube-scheduler +1\/1 +Running/);
});

test("nodes, namespaces, api-resources", async () => {
  assert.match((await run("kubectl get nodes")).stdout, /^NAME +STATUS +ROLES +AGE +VERSION\nnode-1 +Ready +<none> +\d+s/);
  assert.match((await run("kubectl get ns")).stdout, /\ndefault +Active +\d+s\n/);
  assert.match((await run("kubectl api-resources")).stdout, /\ndeployments +deploy +apps\/v1 +true +Deployment\n/);
});

test("describe pod follows kubectl describe layout", async () => {
  const name = (await run("kubectl get pods -o name")).stdout.split("\n")[0];
  const r = await run(`kubectl describe ${name}`);
  assert.equal(r.code, 0);
  for (const re of [
    /^Name: {13}web-/,
    /\nNamespace: {8}default\nPriority: {9}0\nService Account: {2}default\n/,
    /\nNode: {13}node-\d\/192\.168\.1\.\d\n/,
    /\nStatus: {11}Running\n/,
    /\nControlled By: {2}ReplicaSet\/web-/,
    /\nContainers:\n  nginx:\n    Container ID: +simulator:\/\//,
    /\n    State: +Running\n      Started: +\w{3}, \d\d \w{3} \d{4}/,
    /\n    Ready: +True\n    Restart Count: +0\n/,
    /\nConditions:\n  Type +Status\n/,
    /\nQoS Class: +BestEffort\n/,
    /\nEvents:\n  Type {4}Reason {5}Age +From +Message\n  ---- {4}------ {5}---- +---- +-------\n  Normal {2}Scheduled/,
  ]) {
    assert.match(r.stdout, re);
  }
});

test("describe deployment", async () => {
  const r = await run("kubectl describe deploy web");
  assert.match(r.stdout, /\nReplicas: +3 desired \| 3 updated \| 3 total \| 3 available \| 0 unavailable\n/);
  assert.match(r.stdout, /\nStrategyType: +RollingUpdate\n/);
  assert.match(r.stdout, /\nRollingUpdateStrategy: +25% max unavailable, 25% max surge\n/);
  assert.match(r.stdout, /\nPod Template:\n  Labels: +app=web\n  Containers:\n   nginx:\n    Image: +nginx:1\.25\n/);
  assert.match(r.stdout, /\nNewReplicaSet: +web-\w+ \(3\/3 replicas created\)\n/);
  assert.match(r.stdout, /ScalingReplicaSet +\S+ +deployment-controller +Scaled up replica set web-\w+ (from 0 )?to 3/);
});

test("expose, get svc, describe svc, apply a directory", async () => {
  assert.equal((await run("kubectl expose deployment web --port=80 --type=NodePort")).stdout, "service/web exposed\n");
  const r = await run("kubectl get svc web -o wide");
  assert.match(r.stdout, /^NAME +TYPE +CLUSTER-IP +EXTERNAL-IP +PORT\(S\) +AGE +SELECTOR\nweb +NodePort +10\.96\.\d+\.\d+ +<none> +80:3\d{4}\/TCP +\d+s +app=web\n$/);
  assert.equal((await run("kubectl apply -f manifests/")).stdout, "service/web-svc created\n");
  await sim.advance(3000);
  const d = await run("kubectl describe svc web-svc");
  assert.match(d.stdout, /\nType: +ClusterIP\n/);
  assert.match(d.stdout, /\nPort: +<unset> +8080\/TCP\nTargetPort: +80\/TCP\nEndpoints: +10\.0\.\d+\.\d+:80,/);
  // The Service really routes to the nginx pods.
  const res = await sim.cluster.fetch("http://node-1:" + /80:(\d+)\/TCP/.exec(r.stdout)[1] + "/");
  assert.equal(res.status, 200);
  assert.match(res.body, /Welcome to nginx!/);
});

test("logs of an nginx pod, --tail, and access log lines", async () => {
  const name = (await run("kubectl get pods -o name")).stdout.split("\n")[0];
  const r = await run(`kubectl logs ${name}`);
  assert.match(r.stdout, /^\/docker-entrypoint\.sh: /);
  assert.equal((await run(`kubectl logs ${name} --tail=1`)).stdout.split("\n").length, 2);
  const viaDeploy = await run("kubectl logs deploy/web");
  assert.match(viaDeploy.stderr, /^Found 3 pods, using pod\/web-/);
});

test("scale", async () => {
  assert.equal((await run("kubectl scale deployment/web --replicas=5")).stdout, "deployment.apps/web scaled\n");
  await sim.advance(5000);
  assert.match((await run("kubectl get deploy web")).stdout, /\nweb +5\/5 /);
  assert.equal((await run("kubectl scale deploy web --replicas=2")).stdout, "deployment.apps/web scaled\n");
  await sim.advance(40_000);
  assert.equal((await run("kubectl get pods -o name")).stdout.trim().split("\n").length, 2);
});

test("run, create, dry-run output", async () => {
  assert.equal((await run("kubectl run one --image=nginx:1.27")).stdout, "pod/one created\n");
  const y = await run("kubectl run two --image=nginx --dry-run=client -o yaml");
  assert.equal(
    y.stdout,
    "apiVersion: v1\nkind: Pod\nmetadata:\n  labels:\n    run: two\n  name: two\nspec:\n  containers:\n  - image: nginx\n    name: two\n    resources: {}\n  dnsPolicy: ClusterFirst\n  restartPolicy: Always\nstatus: {}\n",
  );
  assert.equal((await run("kubectl get pod two")).code, 1);
  assert.equal((await run("kubectl create namespace team-a")).stdout, "namespace/team-a created\n");
  assert.equal((await run("kubectl create deployment api -n team-a --image=nginx:1.26 --replicas=2")).stdout, "deployment.apps/api created\n");
  await sim.advance(5000);
  assert.match((await run("kubectl get deploy -n team-a")).stdout, /\napi +2\/2 /);
  assert.match((await run("kubectl get pods")).stdout, /\none +1\/1 +Running/);
});

test("delete waits and prints kubectl's message", async () => {
  assert.equal((await run("kubectl delete pod one")).stdout, 'pod "one" deleted from default namespace\n');
  const gone = await run("kubectl get pod one");
  assert.equal(gone.stderr, 'Error from server (NotFound): pods "one" not found\n');
  assert.equal((await run("kubectl delete ns team-a")).stdout, 'namespace "team-a" deleted\n');
  assert.equal((await run("kubectl delete -f manifests/svc.yaml")).stdout, 'service "web-svc" deleted from default namespace\n');
});

test("errors look like kubectl's", async () => {
  assert.deepEqual(await run("kubectl get foo"), { stdout: "", stderr: 'error: the server doesn\'t have a resource type "foo"\n', code: 1 });
  assert.equal((await run("kubectl describe pod nope")).stderr, 'Error from server (NotFound): pods "nope" not found\n');
  assert.equal((await run("kubectl get deploy nope")).stderr, 'Error from server (NotFound): deployments.apps "nope" not found\n');
  assert.match((await run("kubectl gte pods")).stderr, /^error: unknown command "gte" for "kubectl"\n\nDid you mean this\?\n\tget\n/);
  assert.match((await run("kubectl get pods --nope")).stderr, /^error: unknown flag: --nope/);
  assert.equal((await run("kubectl apply -f missing.yaml")).stderr, 'error: the path "missing.yaml" does not exist\n');
  assert.match((await run("kubectl create deployment x")).stderr, /required flag\(s\) "image" not set/);
  assert.equal((await run("kubectl run x --image=nginx -n nowhere")).stderr, 'Error from server (NotFound): namespaces "nowhere" not found\n');
});

test("validation errors a real API server would return", async () => {
  sim.fs.writeFile(
    "bad.yaml",
    "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: bad\nspec:\n  selector:\n    matchLabels:\n      app: one\n  template:\n    metadata:\n      labels:\n        app: two\n    spec:\n      containers:\n      - name: c\n        image: nginx\n",
  );
  const r = await run("kubectl apply -f bad.yaml");
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'The Deployment "bad" is invalid: spec.template.metadata.labels: Invalid value: {"app":"two"}: `selector` does not match template `labels`\n');
  // a kind the cluster has, in a version it no longer serves (k3s v1.34.1, 22 Dec 2026)
  sim.fs.writeFile("ing.yaml", "apiVersion: extensions/v1beta1\nkind: Ingress\nmetadata:\n  name: web\n");
  assert.equal(
    (await run("kubectl apply -f ing.yaml")).stderr,
    'error: resource mapping not found for name: "web" namespace: "" from "ing.yaml": no matches for kind "Ingress" in version "extensions/v1beta1"\nensure CRDs are installed first\n',
  );
  // and a kind this simulator does not have at all
  sim.fs.writeFile("job.yaml", "apiVersion: batch/v1\nkind: CronJob\nmetadata:\n  name: web\n");
  assert.match((await run("kubectl apply -f job.yaml")).stderr, /no matches for kind "CronJob" in version "batch\/v1"\nensure CRDs are installed first\n$/);
  sim.fs.writeFile("old.yaml", WEB.replace("apps/v1", "extensions/v1beta1"));
  assert.match((await run("kubectl apply -f old.yaml")).stderr, /no matches for kind "Deployment" in version "extensions\/v1beta1"/);
  sim.fs.writeFile("indent.yaml", "apiVersion: v1\nkind: Pod\nmetadata:\n  name: x\n   labels:\n    app: x\n");
  assert.equal((await run("kubectl apply -f indent.yaml")).stderr, "error: error parsing indent.yaml: error converting YAML to JSON: yaml: line 5: mapping values are not allowed in this context\n");
  sim.fs.writeFile("nokind.yaml", "apiVersion: v1\nmetadata:\n  name: x\n");
  assert.match((await run("kubectl apply -f nokind.yaml")).stderr, /error validating data: \[kind not set\]/);
});
