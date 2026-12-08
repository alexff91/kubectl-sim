import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAllDocuments, parse, stringify, YamlError } from "../src/yaml.js";

const DEPLOYMENT = `# from the Kubernetes docs
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nginx-deployment
  labels:
    app: nginx
spec:
  replicas: 3
  selector:
    matchLabels:
      app: nginx
  template:
    metadata:
      labels:
        app: nginx
    spec:
      containers:
      - name: nginx
        image: nginx:1.14.2
        ports:
        - containerPort: 80
`;

test("parses a Deployment manifest", () => {
  const d = parse(DEPLOYMENT);
  assert.equal(d.kind, "Deployment");
  assert.equal(d.spec.replicas, 3);
  assert.deepEqual(d.spec.template.spec.containers, [{ name: "nginx", image: "nginx:1.14.2", ports: [{ containerPort: 80 }] }]);
});

test("multi-document streams, flow collections, quoting, comments", () => {
  const docs = parseAllDocuments(`---
a: [1, "two", 'three', {x: z}]
b: {k: v, n: 2}   # comment
c: "quoted # not a comment"
d: 'it''s'
e: "tab\\tnew\\nline"
---
# empty document follows
---
- one
- two: 2
  three: 3
`);
  assert.equal(docs.length, 2);
  assert.deepEqual(docs[0].a, [1, "two", "three", { x: "z" }]);
  assert.deepEqual(docs[0].b, { k: "v", n: 2 });
  assert.equal(docs[0].c, "quoted # not a comment");
  assert.equal(docs[0].d, "it's");
  assert.equal(docs[0].e, "tab\tnew\nline");
  assert.deepEqual(docs[1], ["one", { two: 2, three: 3 }]);
});

test("YAML 1.1 scalars as kubectl reads them", () => {
  // "y" and "n" are booleans in YAML 1.1 too (go-yaml v2 resolve table).
  assert.deepEqual(parse("{x: y}"), { x: true });
  const v = parse("a: yes\nb: off\nc: 010\nd: 1.5\ne: ~\nf: 0x1F\ng: '010'\nh: 1e3\n");
  assert.deepEqual(v, { a: true, b: false, c: 8, d: 1.5, e: null, f: 31, g: "010", h: 1000 });
});

test("block scalars: literal, folded, chomping", () => {
  const v = parse(`lit: |
  line one
    indented
  line three
strip: |-
  no newline
fold: >
  folded
  text

  para
keep: |+
  kept

end: 1
`);
  assert.equal(v.lit, "line one\n  indented\nline three\n");
  assert.equal(v.strip, "no newline");
  assert.equal(v.fold, "folded text\npara\n");
  assert.equal(v.keep, "kept\n\n");
  assert.equal(v.end, 1);
});

test("indentation mistakes give go-yaml style errors with a line number", () => {
  assert.throws(() => parse("metadata:\n  name: x\n   labels:\n    app: x\n"), (e) => e instanceof YamlError && /line 3: mapping values are not allowed/.test(e.message));
  assert.throws(() => parse("a: 1\nb\n"), /line 2: could not find expected ':'/);
  assert.throws(() => parse("a:\n\tb: 1\n"), /found character that cannot start any token/);
  assert.throws(() => parse("a: 1\na: 2\n"), /mapping key "a" already defined at line 1/);
});

test("stringify uses go-yaml v2 layout as in kubectl -o yaml", () => {
  const out = stringify({
    kind: "Pod",
    apiVersion: "v1",
    metadata: { name: "x", resourceVersion: "12", labels: { "app.kubernetes.io/name": "x", app: "x" }, annotations: { note: "a: b", multi: "l1\nl2\n" } },
    spec: { containers: [{ name: "c", image: "nginx", args: ["-text=hi", "*"], env: [{ name: "ON", value: "on" }, { name: "E", value: "" }] }], empty: {}, none: [] },
    status: { phase: "Running", startTime: "2026-12-08T10:00:00Z", ready: true, count: 3 },
  });
  assert.equal(
    out,
    `apiVersion: v1
kind: Pod
metadata:
  annotations:
    multi: |
      l1
      l2
    note: 'a: b'
  labels:
    app: x
    app.kubernetes.io/name: x
  name: x
  resourceVersion: "12"
spec:
  containers:
  - args:
    - -text=hi
    - '*'
    env:
    - name: "ON"
      value: "on"
    - name: E
      value: ""
    image: nginx
    name: c
  empty: {}
  none: []
status:
  count: 3
  phase: Running
  ready: true
  startTime: "2026-12-08T10:00:00Z"
`,
  );
});

test("stringify then parse round-trips", () => {
  const obj = parse(DEPLOYMENT);
  assert.deepEqual(parse(stringify(obj)), obj);
});
