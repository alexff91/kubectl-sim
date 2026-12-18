// Level 4 "ConfigMaps and Secrets" of the Kubernetes course, checked against what a real cluster
// printed: kubectl on k3s v1.34.1 (rancher/k3s:v1.34.1-k3s1), two captures on 18 Dec 2026.
// Ages, uids and resource versions differ between a real cluster and the simulator, so those
// parts are matched loosely; everything else is the real text.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";
import { base64ErrorAt } from "../src/validate.js";

const pod = (name, env) => `apiVersion: v1
kind: Pod
metadata:
  name: ${name}
spec:
  containers:
  - name: app
    image: busybox:1.36
    command: ["sleep", "3600"]
${env}`;
const keyRef = (kind, name, key, extra = "") => `    env:
    - name: COLOR
      valueFrom:
        ${kind}:
          name: ${name}
${key ? `          key: ${key}\n` : ""}${extra}`;
const WEB = `apiVersion: apps/v1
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
        app: web
    spec:
      containers:
      - name: nginx
        image: nginx:1.25
        envFrom:
        - configMapRef:
            name: app-config
`;
const cm = (name, data) => `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${name}\ndata:\n${data}`;
const secret = (name, body) => `apiVersion: v1\nkind: Secret\nmetadata:\n  name: ${name}\n${body}`;

let sim;
before(async () => {
  sim = await createSimulation({
    files: {
      "app.properties": "color=blue\nsize=3\n",
      "pod-key.yaml": pod("app", keyRef("configMapKeyRef", "app-config", "COLOR")),
      "pod-all.yaml": pod("app-all", "    envFrom:\n    - configMapRef:\n        name: app-config\n"),
      "pod-missing.yaml": pod("missing", keyRef("configMapKeyRef", "nope", "COLOR")),
      "pod-nokey.yaml": pod("nokey", keyRef("configMapKeyRef", "app-config", "COLOUR")),
      "pod-optional.yaml": pod("optional", keyRef("configMapKeyRef", "nope", "COLOR", "          optional: true\n")),
      "pod-badfield.yaml": pod("badfield", keyRef("configMapRef", "app-config", "COLOR")),
      "pod-nokeyfield.yaml": pod("nokeyfield", keyRef("configMapKeyRef", "app-config", "")),
      "envfrom-badfield.yaml": pod("envfrom-badfield", "    envFrom:\n    - configMapKeyRef:\n        name: app-config\n"),
      "env-number.yaml": pod("env-number", "    env:\n    - name: SIZE\n      value: 3\n"),
      "env-bool.yaml": pod("env-bool", "    env:\n    - name: DEBUG\n      value: true\n"),
      "env-quoted.yaml": pod("env-quoted", '    env:\n    - name: SIZE\n      value: "3"\n    - name: DEBUG\n      value: "true"\n'),
      "pod-secret.yaml": pod("api", keyRef("secretKeyRef", "db", "PASSWORD").replace("name: COLOR", "name: DB_PASSWORD")),
      "pod-nosecret.yaml": pod("nosecret", keyRef("secretKeyRef", "vault", "PASSWORD")),
      "pod-secretnokey.yaml": pod("secretnokey", keyRef("secretKeyRef", "db", "PASS")),
      "web.yaml": WEB,
      "cm.yaml": cm("app-config", "  COLOR: green\n  GREETING: hello\n"),
      "cm-number.yaml": cm("sizes", "  SIZE: 3\n"),
      "cm-bool.yaml": cm("flags", "  DEBUG: true\n"),
      "cm-quoted.yaml": cm("sizes", '  SIZE: "3"\n  DEBUG: "true"\n'),
      "secret-plain.yaml": secret("plain", "data:\n  PASSWORD: s3cret\n"),
      "secret-plain7.yaml": secret("plain7", "data:\n  KEY: abc123!\n"),
      "secret-plain8.yaml": secret("plain8", "data:\n  PASSWORD: password\n"),
      "secret-number.yaml": secret("number", "data:\n  PORT: 5432\n"),
      "secret-string.yaml": secret("db2", 'stringData:\n  PASSWORD: s3cret\n  PORT: "5432"\n'),
    },
  });
});
after(() => sim.close());
const run = (line) => sim.run(line);
const AGE = "\\d+[smh](\\d+[sm])?";
const re = (s) => new RegExp(s);
const RFC1123 =
  "a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')";
const KEYRULE = "a valid config key must consist of alphanumeric characters, '-', '_' or '.' (e.g. 'key.name',  or 'KEY_NAME',  or 'key-name', regex used for validation is '[-._a-zA-Z0-9]+')";
const ENV = (name, mine) =>
  re(`^PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\\nHOSTNAME=${name}\\n${mine}(KUBERNETES_[A-Z0-9_]+=\\S+\\n){8}HOME=/root\\n$`);

test("every namespace has kube-root-ca.crt, and it comes back when deleted", async () => {
  assert.match((await run("kubectl get cm")).stdout, re(`^NAME +DATA +AGE\\nkube-root-ca\\.crt +1 +${AGE}\\n$`));
  const d = (await run("kubectl describe cm kube-root-ca.crt")).stdout;
  assert.ok(
    d.startsWith(
      "Name:         kube-root-ca.crt\nNamespace:    default\nLabels:       <none>\nAnnotations:  kubernetes.io/description:\n                Contains a CA bundle that can be used to verify the kube-apiserver when using internal endpoints such as the internal service IP or kubern...\n\nData\n====\nca.crt:\n----\n-----BEGIN CERTIFICATE-----\n",
    ),
    d,
  );
  assert.ok(d.endsWith("-----END CERTIFICATE-----\n\n\n\nBinaryData\n====\n\nEvents:  <none>\n"), d);
  assert.equal((await run("kubectl delete cm kube-root-ca.crt")).stdout, 'configmap "kube-root-ca.crt" deleted from default namespace\n');
  assert.match((await run("kubectl get cm")).stdout, re(`^NAME +DATA +AGE\\nkube-root-ca\\.crt +1 +0s\\n$`));
});

test("create configmap: created, listed, described, and its errors", async () => {
  assert.equal((await run("kubectl create configmap app-config --from-literal=COLOR=blue --from-literal=GREETING=hello")).stdout, "configmap/app-config created\n");
  assert.deepEqual(await run("kubectl create configmap app-config --from-literal=COLOR=blue"), { stdout: "", stderr: 'error: failed to create configmap: configmaps "app-config" already exists\n', code: 1 });
  assert.match((await run("kubectl get cm")).stdout, re(`^NAME +DATA +AGE\\napp-config +2 +0s\\nkube-root-ca\\.crt +1 +${AGE}\\n$`));
  assert.equal((await run("kubectl get cm app-config")).stdout, "NAME         DATA   AGE\napp-config   2      0s\n");
  assert.equal(
    (await run("kubectl describe cm app-config")).stdout,
    "Name:         app-config\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nData\n====\nCOLOR:\n----\nblue\n\nGREETING:\n----\nhello\n\n\nBinaryData\n====\n\nEvents:  <none>\n",
  );
  assert.match(
    (await run("kubectl get configmap app-config -o yaml")).stdout,
    /^apiVersion: v1\ndata:\n  COLOR: blue\n  GREETING: hello\nkind: ConfigMap\nmetadata:\n  creationTimestamp: "[^"]+"\n  name: app-config\n  namespace: default\n  resourceVersion: "\d+"\n  uid: \S+\n$/,
  );
  assert.match(
    (await run("kubectl get cm app-config -o json")).stdout,
    /^\{\n    "apiVersion": "v1",\n    "data": \{\n        "COLOR": "blue",\n        "GREETING": "hello"\n    \},\n    "kind": "ConfigMap",\n    "metadata": \{\n        "creationTimestamp": "[^"]+",\n        "name": "app-config",\n        "namespace": "default",\n        "resourceVersion": "\d+",\n        "uid": "[^"]+"\n    \}\n\}\n$/,
  );
  assert.equal((await run("kubectl create configmap empty")).stdout, "configmap/empty created\n");
  assert.equal((await run("kubectl describe cm empty")).stdout, "Name:         empty\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nData\n====\n\nBinaryData\n====\n\nEvents:  <none>\n");
  const err = async (line) => (await run(line)).stderr;
  assert.equal(await err("kubectl create configmap"), "error: exactly one NAME is required, got 0\nSee 'kubectl create configmap -h' for help and examples\n");
  assert.equal(await err("kubectl create configmap two --from-literal=COLOR=blue SIZE=3"), "error: exactly one NAME is required, got 2\nSee 'kubectl create configmap -h' for help and examples\n");
  assert.equal(await err("kubectl create configmap bad --from-literal=COLOR"), "error: invalid literal source COLOR, expected key=value\n");
  assert.equal(await err("kubectl create configmap bad --from-literal==blue"), "error: invalid literal source =blue, expected key=value\n");
  assert.equal(await err("kubectl create configmap Bad_Name --from-literal=A=b"), `error: failed to create configmap: ConfigMap "Bad_Name" is invalid: metadata.name: Invalid value: "Bad_Name": ${RFC1123}\n`);
  assert.equal((await sim.run(["create", "configmap", "sp", "--from-literal=MY KEY=x"])).stderr, `error: "MY KEY" is not a valid key name for a ConfigMap: ${KEYRULE}\n`);
  assert.equal(await err("kubectl create configmap dup --from-literal=A=1 --from-literal=A=2"), 'error: cannot add key "A", another key by that name already exists in Data for ConfigMap "dup"\n');
  assert.equal(await err("kubectl create configmap nofile --from-file=nope.txt"), "error: error reading nope.txt: no such file or directory\n");
  assert.equal((await run("kubectl create configmap dry --from-literal=COLOR=green --dry-run=client -o yaml")).stdout, "apiVersion: v1\ndata:\n  COLOR: green\nkind: ConfigMap\nmetadata:\n  name: dry\n");
  assert.equal((await run("kubectl get cm dry")).stderr, 'Error from server (NotFound): configmaps "dry" not found\n');
});

test("create configmap from a file and from an env file", async () => {
  assert.equal((await run("kubectl create configmap from-file --from-file=app.properties")).stdout, "configmap/from-file created\n");
  assert.equal(
    (await run("kubectl describe cm from-file")).stdout,
    "Name:         from-file\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nData\n====\napp.properties:\n----\ncolor=blue\nsize=3\n\n\n\nBinaryData\n====\n\nEvents:  <none>\n",
  );
  assert.equal((await run("kubectl create configmap from-env --from-env-file=app.properties")).stdout, "configmap/from-env created\n");
  assert.equal((await run("kubectl get cm from-env")).stdout, "NAME       DATA   AGE\nfrom-env   2      0s\n");
  assert.equal(
    (await run("kubectl describe cm from-env")).stdout,
    "Name:         from-env\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nData\n====\ncolor:\n----\nblue\n\nsize:\n----\n3\n\n\nBinaryData\n====\n\nEvents:  <none>\n",
  );
});

test("-o jsonpath: a field, a map, text, a missing field, a list", async () => {
  const out = async (t) => (await sim.run(["get", "cm", "app-config", "-o", `jsonpath=${t}`])).stdout;
  assert.equal(await out("{.data.COLOR}"), "blue");
  assert.equal(await out("{.data}"), '{"COLOR":"blue","GREETING":"hello"}');
  assert.equal(await out("{.data.NOPE}"), "");
  assert.equal(await out("{.metadata.name}"), "app-config");
  assert.equal(await out('{.data.COLOR}{"\\n"}'), "blue\n");
  assert.equal(await out("{.data.COLOR} {.data.GREETING}"), "blue hello");
  assert.equal(await out(".data.COLOR"), ".data.COLOR");
  assert.equal((await sim.run(["get", "cm", "app-config", "-o", "jsonpath={.data.COLOR"])).stderr, "error: error parsing jsonpath {.data.COLOR, unclosed action\n");
  assert.equal((await run("kubectl get cm app-config -o jsonpath")).stderr, "error: template format specified but no template given\n");
  assert.equal((await sim.run(["get", "cm", "-l", "nope=1", "-o", "jsonpath={.items[*].metadata.name}"])).stdout, "");
  assert.match((await sim.run(["get", "cm", "-o", "jsonpath={.items[*].metadata.name}"])).stdout, /^app-config empty from-env from-file kube-root-ca\.crt$/);
  assert.equal((await sim.run(["get", "cm", "-o", "jsonpath={.items[0].metadata.name}"])).stdout, "app-config");
});

test("a pod reads the ConfigMap: one key, every key, and what it cannot start without", async () => {
  for (const f of ["pod-key", "pod-all", "pod-missing", "pod-nokey", "pod-optional"]) assert.match((await run(`kubectl apply -f ${f}.yaml`)).stdout, /^pod\/\S+ created\n$/);
  assert.equal(
    (await run("kubectl apply -f pod-badfield.yaml")).stderr,
    'Error from server (BadRequest): error when creating "pod-badfield.yaml": Pod in version "v1" cannot be handled as a Pod: strict decoding error: unknown field "spec.containers[0].env[0].valueFrom.configMapRef"\n',
  );
  assert.equal(
    (await run("kubectl apply -f envfrom-badfield.yaml")).stderr,
    'Error from server (BadRequest): error when creating "envfrom-badfield.yaml": Pod in version "v1" cannot be handled as a Pod: strict decoding error: unknown field "spec.containers[0].envFrom[0].configMapKeyRef"\n',
  );
  assert.equal((await run("kubectl apply -f pod-nokeyfield.yaml")).stderr, 'The Pod "nokeyfield" is invalid: spec.containers[0].env[0].valueFrom.configMapKeyRef.key: Required value\n');
  assert.equal(
    (await run("kubectl apply -f env-number.yaml")).stderr,
    'Error from server (BadRequest): error when creating "env-number.yaml": Pod in version "v1" cannot be handled as a Pod: json: cannot unmarshal number into Go struct field EnvVar.spec.containers.env.value of type string\n',
  );
  assert.equal(
    (await run("kubectl apply -f env-bool.yaml")).stderr,
    'Error from server (BadRequest): error when creating "env-bool.yaml": Pod in version "v1" cannot be handled as a Pod: json: cannot unmarshal bool into Go struct field EnvVar.spec.containers.env.value of type string\n',
  );
  assert.equal((await run("kubectl apply -f env-quoted.yaml")).stdout, "pod/env-quoted created\n");
  await sim.advance(27_000);
  assert.match(
    (await run("kubectl get pods")).stdout,
    re(
      `^NAME +READY +STATUS +RESTARTS +AGE\\napp +1/1 +Running +0 +27s\\napp-all +1/1 +Running +0 +27s\\nenv-quoted +1/1 +Running +0 +27s\\nmissing +0/1 +CreateContainerConfigError +0 +27s\\nnokey +0/1 +CreateContainerConfigError +0 +27s\\noptional +1/1 +Running +0 +27s\\n$`,
    ),
  );
  assert.match((await run("kubectl exec app -- env")).stdout, ENV("app", "COLOR=blue\\n"));
  assert.match((await run("kubectl exec app -- printenv")).stdout, ENV("app", "COLOR=blue\\n"));
  assert.match((await run("kubectl exec app-all -- env")).stdout, ENV("app-all", "COLOR=blue\\nGREETING=hello\\n"));
  assert.match((await run("kubectl exec optional -- env")).stdout, ENV("optional", ""));
  assert.deepEqual(await run("kubectl exec app -- printenv COLOR"), { stdout: "blue\n", stderr: "", code: 0 });
  assert.deepEqual(await run("kubectl exec app -- printenv GREETING"), { stdout: "", stderr: "command terminated with exit code 1\n", code: 1 });
  assert.equal((await run("kubectl exec app -- printenv HOME")).stdout, "/root\n");
  assert.equal((await run("kubectl exec app -- printenv HOSTNAME")).stdout, "app\n");
  assert.equal((await sim.run(["exec", "app", "--", "sh", "-c", "echo $COLOR"])).stdout, "blue\n");
  assert.equal((await sim.run(["exec", "app", "--", "sh", "-c", 'echo "color is $COLOR"'])).stdout, "color is blue\n");
  assert.equal((await sim.run(["exec", "app", "--", "sh", "-c", 'echo "$HOME and $NOPE."'])).stdout, "/root and .\n");
  assert.equal((await sim.run(["exec", "app", "--", "sh", "-c", "echo $NOPE"])).stdout, "\n");
  assert.equal((await run("kubectl exec app -- echo hello")).stdout, "hello\n");
  assert.equal((await run("kubectl exec app -- echo")).stdout, "\n");
  assert.equal((await run("kubectl exec env-quoted -- printenv SIZE")).stdout, "3\n");
  assert.equal((await run("kubectl exec env-quoted -- printenv DEBUG")).stdout, "true\n");
  const d = (await run("kubectl describe pod app-all")).stdout;
  assert.match(d, /\n    Environment Variables from:\n      app-config  ConfigMap  Optional: false\n    Environment:  <none>\n/);
  assert.match((await run("kubectl describe pod app")).stdout, /\n    Environment:\n      COLOR:  <set to the key 'COLOR' of config map 'app-config'>  Optional: false\n/);
  assert.match((await run("kubectl describe pod optional")).stdout, /\n      COLOR:  <set to the key 'COLOR' of config map 'nope'>  Optional: true\n/);
  const m = (await run("kubectl describe pod missing")).stdout;
  assert.match(m, /\n    State:          Waiting\n      Reason:       CreateContainerConfigError\n/);
  assert.match(m, /\n  Warning  Failed +\d+s \(x\d+ over \d+s\) +kubelet +Error: configmap "nope" not found\n/);
  assert.match((await run("kubectl describe pod nokey")).stdout, /kubelet +Error: couldn't find key COLOUR in ConfigMap default\/app-config\n/);
  assert.equal((await run("kubectl logs missing")).stderr, 'Error from server (BadRequest): container "app" in pod "missing" is waiting to start: CreateContainerConfigError\n');
  assert.equal((await run("kubectl exec missing -- env")).stderr, 'error: Internal error occurred: unable to upgrade connection: container not found ("app")\n');
  // the pod starts by itself once the ConfigMap exists
  assert.equal((await run("kubectl create configmap nope --from-literal=COLOR=red")).stdout, "configmap/nope created\n");
  await sim.advance(45_000);
  assert.match((await run("kubectl get pod missing")).stdout, /\nmissing +1\/1 +Running +0 +72s\n$/);
  assert.equal((await run("kubectl exec missing -- printenv COLOR")).stdout, "red\n");
  assert.match((await run("kubectl get pod nokey")).stdout, /CreateContainerConfigError/);
});

test("a changed ConfigMap reaches the pods only after a rollout restart", async () => {
  assert.equal((await run("kubectl apply -f web.yaml")).stdout, "deployment.apps/web created\n");
  await sim.advance(40_000);
  assert.deepEqual(await run("kubectl exec deploy/web -- printenv COLOR"), { stdout: "blue\n", stderr: "", code: 0 });
  assert.equal((await run("kubectl exec deployment/web -- printenv COLOR")).stdout, "blue\n");
  assert.equal((await run("kubectl exec deploy web -- printenv COLOR")).stderr, 'Error from server (NotFound): pods "deploy" not found\n');
  assert.match(
    (await run("kubectl exec deploy/web -- env")).stdout,
    re(`^PATH=\\S+\\nHOSTNAME=web-[a-z0-9]+-[a-z0-9]{5}\\nNGINX_VERSION=1\\.25\\.5\\nNJS_VERSION=0\\.8\\.4\\nNJS_RELEASE=3~bookworm\\nPKG_RELEASE=1~bookworm\\nCOLOR=blue\\nGREETING=hello\\n(KUBERNETES_[A-Z0-9_]+=\\S+\\n){8}HOME=/root\\n$`),
  );
  assert.match((await run("kubectl describe deployment web")).stdout, /\n    Environment Variables from:\n      app-config   ConfigMap  Optional: false\n    Environment:   <none>\n    Mounts:        <none>\n/);
  // made by `kubectl create`, so the first apply warns
  const first = await run("kubectl apply -f cm.yaml");
  assert.equal(first.stdout, "configmap/app-config configured\n");
  assert.equal(
    first.stderr,
    "Warning: resource configmaps/app-config is missing the kubectl.kubernetes.io/last-applied-configuration annotation which is required by kubectl apply. kubectl apply should only be used on resources created declaratively by either kubectl create --save-config or kubectl apply. The missing annotation will be patched automatically.\n",
  );
  assert.deepEqual(await run("kubectl apply -f cm.yaml"), { stdout: "configmap/app-config unchanged\n", stderr: "", code: 0 });
  assert.match(
    (await run("kubectl get cm app-config -o yaml")).stdout,
    /^apiVersion: v1\ndata:\n  COLOR: green\n  GREETING: hello\nkind: ConfigMap\nmetadata:\n  annotations:\n    kubectl\.kubernetes\.io\/last-applied-configuration: \|\n      \{"apiVersion":"v1","data":\{"COLOR":"green","GREETING":"hello"\},"kind":"ConfigMap","metadata":\{"annotations":\{\},"name":"app-config","namespace":"default"\}\}\n  creationTimestamp: /,
  );
  assert.match((await run("kubectl describe cm app-config")).stdout, /\nAnnotations:  <none>\n\nData\n====\nCOLOR:\n----\ngreen\n/);
  await sim.advance(60_000);
  assert.equal((await run("kubectl exec deploy/web -- printenv COLOR")).stdout, "blue\n");
  assert.equal((await run("kubectl exec app -- printenv COLOR")).stdout, "blue\n");
  assert.equal((await run("kubectl rollout restart deployment web")).stdout, "deployment.apps/web restarted\n");
  await sim.advance(40_000);
  assert.equal((await run("kubectl exec deploy/web -- printenv COLOR")).stdout, "green\n");
  assert.match((await run("kubectl get rs")).stdout, /\nweb-[a-z0-9]+ +2 +2 +2 +\d+s\n/);
  assert.equal((await run("kubectl rollout restart deployment/web")).stdout, "deployment.apps/web restarted\n");
  assert.equal((await run("kubectl rollout restart web")).stderr, 'error: the server doesn\'t have a resource type "web"\n');
  assert.equal((await run("kubectl rollout restart")).stderr, "error: required resource not specified\n");
  assert.equal((await run("kubectl rollout restart pod app")).stderr, 'error: pods "app" restarting is not supported\n');
  assert.equal((await run("kubectl rollout restart deployment nope")).stderr, 'Error from server (NotFound): deployments.apps "nope" not found\n');
  // deleting the ConfigMap leaves running pods alone; a new pod cannot start
  assert.equal((await run("kubectl delete cm app-config")).stdout, 'configmap "app-config" deleted from default namespace\n');
  assert.equal((await run("kubectl exec app -- printenv COLOR")).stdout, "blue\n");
  await run("kubectl delete pod app");
  await run("kubectl apply -f pod-key.yaml");
  await sim.advance(20_000);
  assert.match((await run("kubectl get pod app")).stdout, /\napp +0\/1 +CreateContainerConfigError +0 +20s\n$/);
});

test("YAML: a number or a bool where a string belongs is refused", async () => {
  assert.equal(
    (await run("kubectl apply -f cm-number.yaml")).stderr,
    'Error from server (BadRequest): error when creating "cm-number.yaml": ConfigMap in version "v1" cannot be handled as a ConfigMap: json: cannot unmarshal number into Go struct field ConfigMap.data of type string\n',
  );
  assert.equal(
    (await run("kubectl apply -f cm-bool.yaml")).stderr,
    'Error from server (BadRequest): error when creating "cm-bool.yaml": ConfigMap in version "v1" cannot be handled as a ConfigMap: json: cannot unmarshal bool into Go struct field ConfigMap.data of type string\n',
  );
  assert.equal((await run("kubectl apply -f cm-quoted.yaml")).stdout, "configmap/sizes created\n");
  assert.equal(
    (await run("kubectl describe cm sizes")).stdout,
    "Name:         sizes\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nData\n====\nDEBUG:\n----\ntrue\n\nSIZE:\n----\n3\n\n\nBinaryData\n====\n\nEvents:  <none>\n",
  );
});

test("create secret generic: sizes in describe, base64 in yaml, and its errors", async () => {
  assert.equal((await run("kubectl get secrets")).stderr, "No resources found in default namespace.\n");
  assert.equal((await run("kubectl create secret generic db --from-literal=PASSWORD=s3cret --from-literal=USER=app")).stdout, "secret/db created\n");
  assert.deepEqual(await run("kubectl create secret generic db --from-literal=PASSWORD=x"), { stdout: "", stderr: 'error: failed to create secret secrets "db" already exists\n', code: 1 });
  assert.equal((await run("kubectl get secrets")).stdout, "NAME   TYPE     DATA   AGE\ndb     Opaque   2      0s\n");
  assert.equal((await run("kubectl describe secret db")).stdout, "Name:         db\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nType:  Opaque\n\nData\n====\nPASSWORD:  6 bytes\nUSER:      3 bytes\n");
  assert.match(
    (await run("kubectl get secret db -o yaml")).stdout,
    /^apiVersion: v1\ndata:\n  PASSWORD: czNjcmV0\n  USER: YXBw\nkind: Secret\nmetadata:\n  creationTimestamp: "[^"]+"\n  name: db\n  namespace: default\n  resourceVersion: "\d+"\n  uid: \S+\ntype: Opaque\n$/,
  );
  assert.equal((await sim.run(["get", "secret", "db", "-o", "jsonpath={.data.PASSWORD}"])).stdout, "czNjcmV0");
  assert.equal((await sim.run(["get", "secret", "db", "-o", "jsonpath={.data}"])).stdout, '{"PASSWORD":"czNjcmV0","USER":"YXBw"}');
  assert.equal((await sim.run(["get", "secret", "db", "-o", "jsonpath={.type}"])).stdout, "Opaque");
  const err = async (line) => (await run(line)).stderr;
  assert.equal(await err("kubectl create secret db2 --from-literal=A=b"), "error: unknown flag: --from-literal\nSee 'kubectl create secret --help' for usage.\n");
  assert.equal(await err("kubectl create secret generic"), "error: exactly one NAME is required, got 0\nSee 'kubectl create secret generic -h' for help and examples\n");
  assert.equal(await err("kubectl create secret generic two --from-literal=A=1 B=2"), "error: exactly one NAME is required, got 2\nSee 'kubectl create secret generic -h' for help and examples\n");
  assert.equal(await err("kubectl create secret generic nokey --from-literal=PASSWORD"), "error: invalid literal source PASSWORD, expected key=value\n");
  assert.equal(await err("kubectl create secret generic Bad_Name --from-literal=A=b"), `error: failed to create secret Secret "Bad_Name" is invalid: metadata.name: Invalid value: "Bad_Name": ${RFC1123}\n`);
  assert.equal((await sim.run(["create", "secret", "generic", "sp", "--from-literal=MY KEY=x"])).stderr, `error: "MY KEY" is not valid key name for a Secret ${KEYRULE}\n`);
  assert.equal(await err("kubectl create secret generic dup --from-literal=A=1 --from-literal=A=2"), "error: cannot add key A, another key by that name already exists\n");
  const help = await run("kubectl create secret");
  assert.equal(help.code, 1);
  assert.match(help.stdout, /^Create a secret with specified type\.\n\n A docker-registry type secret is for accessing a container registry\.\n/);
  assert.match(help.stdout, /\nUsage:\n  kubectl create secret \(docker-registry \| generic \| tls\) \[options\]\n/);
  assert.equal((await run("kubectl create secret generic nolit")).stdout, "secret/nolit created\n");
  assert.equal((await run("kubectl describe secret nolit")).stdout, "Name:         nolit\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nType:  Opaque\n\nData\n====\n");
  assert.equal((await run("kubectl create secret generic dry --from-literal=PASSWORD=s3cret --dry-run=client -o yaml")).stdout, "apiVersion: v1\ndata:\n  PASSWORD: czNjcmV0\nkind: Secret\nmetadata:\n  name: dry\n");
});

test("a Secret from YAML: data must be base64, stringData is plain", async () => {
  assert.equal(
    (await run("kubectl apply -f secret-plain.yaml")).stderr,
    'Error from server (BadRequest): error when creating "secret-plain.yaml": Secret in version "v1" cannot be handled as a Secret: illegal base64 data at input byte 4\n',
  );
  assert.equal(
    (await run("kubectl apply -f secret-plain7.yaml")).stderr,
    'Error from server (BadRequest): error when creating "secret-plain7.yaml": Secret in version "v1" cannot be handled as a Secret: illegal base64 data at input byte 6\n',
  );
  // eight characters of the base64 alphabet decode, to six bytes of nonsense
  assert.equal((await run("kubectl apply -f secret-plain8.yaml")).stdout, "secret/plain8 created\n");
  assert.equal(
    (await run("kubectl apply -f secret-number.yaml")).stderr,
    'Error from server (BadRequest): error when creating "secret-number.yaml": Secret in version "v1" cannot be handled as a Secret: json: cannot unmarshal number into Go struct field Secret.data of type []uint8\n',
  );
  assert.equal((await run("kubectl apply -f secret-string.yaml")).stdout, "secret/db2 created\n");
  assert.equal((await run("kubectl describe secret db2")).stdout, "Name:         db2\nNamespace:    default\nLabels:       <none>\nAnnotations:  <none>\n\nType:  Opaque\n\nData\n====\nPASSWORD:  6 bytes\nPORT:      4 bytes\n");
  assert.equal((await run("kubectl apply -f secret-string.yaml")).stdout, "secret/db2 configured\n");
  assert.equal(base64ErrorAt("czNjcmV0"), undefined);
  assert.equal(base64ErrorAt("czNjcmV0Cg=="), undefined);
  assert.equal(base64ErrorAt("YXBw"), undefined);
  assert.equal(base64ErrorAt("s3cret"), 4);
  assert.equal(base64ErrorAt("abc123!"), 6);
});

test("a pod reads the Secret as plain text; a missing Secret or key stops it", async () => {
  for (const f of ["pod-secret", "pod-nosecret", "pod-secretnokey"]) await run(`kubectl apply -f ${f}.yaml`);
  await sim.advance(26_000);
  assert.match((await run("kubectl exec api -- env")).stdout, ENV("api", "DB_PASSWORD=s3cret\\n"));
  assert.equal((await run("kubectl exec api -- printenv DB_PASSWORD")).stdout, "s3cret\n");
  assert.match((await run("kubectl describe pod api")).stdout, /\n      DB_PASSWORD:  <set to the key 'PASSWORD' in secret 'db'>  Optional: false\n/);
  assert.match((await run("kubectl get pod nosecret")).stdout, /\nnosecret +0\/1 +CreateContainerConfigError +0 +26s\n$/);
  assert.match((await run("kubectl describe pod nosecret")).stdout, /kubelet +Error: secret "vault" not found\n/);
  assert.match((await run("kubectl describe pod secretnokey")).stdout, /kubelet +Error: couldn't find key PASS in Secret default\/db\n/);
  assert.equal((await run("kubectl delete secret db")).stdout, 'secret "db" deleted from default namespace\n');
  assert.equal((await run("kubectl delete secret db")).stderr, 'Error from server (NotFound): secrets "db" not found\n');
});

test("nginx images carry their own ENV lines", async () => {
  for (const v of ["1.26", "1.27"]) await run(`kubectl run n${v.replace(".", "")} --image=nginx:${v}`);
  await sim.advance(30_000);
  assert.match((await run("kubectl exec n126 -- env")).stdout, /\nHOSTNAME=n126\nNGINX_VERSION=1\.26\.3\nNJS_VERSION=0\.8\.9\nNJS_RELEASE=1~bookworm\nPKG_RELEASE=1~bookworm\nDYNPKG_RELEASE=2~bookworm\nKUBERNETES_/);
  assert.match((await run("kubectl exec n127 -- env")).stdout, /\nHOSTNAME=n127\nNGINX_VERSION=1\.27\.5\nNJS_VERSION=0\.8\.10\nNJS_RELEASE=1~bookworm\nPKG_RELEASE=1~bookworm\nDYNPKG_RELEASE=1~bookworm\nKUBERNETES_/);
});
