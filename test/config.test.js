import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation, BaseImageForTests } from "./fixtures.js";

const APP = `apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  MODE: production
  LEVEL: "3"
---
apiVersion: v1
kind: Secret
metadata:
  name: db
type: Opaque
stringData:
  DATABASE_URL: postgres://db:5432/app
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: app
spec:
  replicas: 1
  selector:
    matchLabels: {app: app}
  template:
    metadata:
      labels: {app: app}
    spec:
      containers:
      - name: app
        image: example/crashy:1.0
        env:
        - name: MODE
          valueFrom:
            configMapKeyRef: {name: app-config, key: MODE}
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef: {name: db, key: DATABASE_URL}
        envFrom:
        - configMapRef: {name: app-config}
          prefix: CFG_
`;

let sim;
before(async () => {
  sim = await createSimulation({ files: { "app.yaml": APP }, images: [BaseImageForTests] });
});
after(() => sim.close());

test("apply ConfigMap, Secret and a Deployment that reads them", async () => {
  assert.equal((await sim.run("kubectl apply -f app.yaml")).stdout, "configmap/app-config created\nsecret/db created\ndeployment.apps/app created\n");
  // a Secret written with stringData is "configured" on every apply: the stored one has only data (k3s v1.34.1)
  assert.equal((await sim.run("kubectl apply -f app.yaml")).stdout, "configmap/app-config unchanged\nsecret/db configured\ndeployment.apps/app unchanged\n");
  await sim.advance(5000);
  // kube-root-ca.crt is in every namespace of a real cluster
  assert.match((await sim.run("kubectl get cm")).stdout, /^NAME +DATA +AGE\napp-config +2 +\d+s\nkube-root-ca\.crt +1 +\d+s\n$/);
  assert.match((await sim.run("kubectl get secrets")).stdout, /^NAME +TYPE +DATA +AGE\ndb +Opaque +1 +\d+s\n$/);
  const y = (await sim.run("kubectl get secret db -o yaml")).stdout;
  assert.match(y, /\ndata:\n  DATABASE_URL: cG9zdGdyZXM6Ly9kYjo1NDMyL2FwcA==\n/);
});

test("the container sees the values; exec prints them", async () => {
  const pod = (await sim.run("kubectl get pods -l app=app -o name")).stdout.trim();
  assert.match((await sim.run(`kubectl logs ${pod}`)).stdout, /connected\n$/);
  assert.equal((await sim.run(`kubectl exec ${pod} -- printenv MODE`)).stdout, "production\n");
  assert.equal((await sim.run(`kubectl exec ${pod} -- printenv CFG_LEVEL`)).stdout, "3\n");
  const missing = await sim.run(`kubectl exec ${pod} -- printenv NOPE`);
  assert.equal(missing.code, 1);
  assert.equal(missing.stderr, "command terminated with exit code 1\n");
  const d = (await sim.run(`kubectl describe ${pod}`)).stdout;
  assert.match(d, /\n      MODE: +<set to the key 'MODE' of config map 'app-config'> +Optional: false\n/);
  assert.match(d, /\n      DATABASE_URL: +<set to the key 'DATABASE_URL' in secret 'db'> +Optional: false\n/);
  assert.match(d, /\n      app-config +ConfigMap with prefix 'CFG_' +Optional: false\n/);
});

test("a missing ConfigMap blocks the container with CreateContainerConfigError", async () => {
  await sim.run("kubectl delete configmap app-config");
  await sim.run("kubectl rollout restart deployment/app");
  await sim.advance(10_000);
  const pods = (await sim.run("kubectl get pods")).stdout;
  assert.match(pods, /CreateContainerConfigError/);
  const name = /\n(app-\S+) +0\/1 +CreateContainerConfigError/.exec(pods)[1];
  assert.match((await sim.run(`kubectl describe pod ${name}`)).stdout, /Warning +Failed +\S+.* +kubelet +Error: configmap "app-config" not found/);
});

test("create configmap / secret generic from literals", async () => {
  assert.equal((await sim.run("kubectl create configmap app-config --from-literal=MODE=staging --from-literal=LEVEL=1")).stdout, "configmap/app-config created\n");
  assert.equal((await sim.run("kubectl create secret generic token --from-literal=TOKEN=s3cr3t")).stdout, "secret/token created\n");
  assert.equal((await sim.run("kubectl create configmap app-config --from-literal=A=1")).stderr, 'error: failed to create configmap: configmaps "app-config" already exists\n');
  await sim.advance(30_000);
  assert.doesNotMatch((await sim.run("kubectl get pods")).stdout, /CreateContainerConfigError/);
});
