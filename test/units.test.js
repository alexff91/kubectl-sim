import { test } from "node:test";
import assert from "node:assert/strict";
import { TabWriter, kubectlTable } from "../src/tabwriter.js";
import { humanDuration, rfc1123z } from "../src/duration.js";
import { tokenize, parseFlags } from "../src/argv.js";
import { parseSelector, matchesSelector, formatLabelSelector } from "../src/selectors.js";
import { canonicalQuantity, describeProbe } from "../src/describe.js";
import { parseQuantity } from "../src/images.js";

test("kubectlTable matches the column layout of kubectl get pods", () => {
  // From the Kubernetes docs (Deployments page), kubectl v1.x output.
  const out = kubectlTable([
    ["NAME", "READY", "STATUS", "RESTARTS", "AGE"],
    ["nginx-deployment-75675f5897-7ci7o", "1/1", "Running", "0", "18s"],
    ["nginx-deployment-75675f5897-kzszj", "1/1", "Running", "0", "18s"],
  ]);
  assert.equal(
    out,
    "NAME                                READY   STATUS    RESTARTS   AGE\n" +
      "nginx-deployment-75675f5897-7ci7o   1/1     Running   0          18s\n" +
      "nginx-deployment-75675f5897-kzszj   1/1     Running   0          18s\n",
  );
});

test("tabwriter column blocks end at a line without that cell, as in Go", () => {
  const w = new TabWriter({ minwidth: 0, padding: 2 });
  w.write("Name:\tweb\nContainers:\n  web:\n    Image:\tnginx\n    Port:\t80/TCP\n");
  assert.equal(w.toString(), "Name:  web\nContainers:\n  web:\n    Image:  nginx\n    Port:   80/TCP\n");
});

test("tabwriter minwidth pads short columns", () => {
  // width = max(minwidth 6, len + padding 3)
  assert.equal(kubectlTable([["A", "B"], ["x", "y"]]), "A     B\nx     y\n");
});

test("humanDuration follows apimachinery duration.HumanDuration", () => {
  const s = 1000;
  const cases = [
    [0, "0s"],
    [59 * s, "59s"],
    [119 * s, "119s"],
    [120 * s, "2m"],
    [150 * s, "2m30s"],
    [10 * 60 * s, "10m"],
    [179 * 60 * s, "179m"],
    [3 * 3600 * s, "3h"],
    [3 * 3600 * s + 5 * 60 * s, "3h5m"],
    [8 * 3600 * s, "8h"],
    [47 * 3600 * s, "47h"],
    [48 * 3600 * s, "2d"],
    [50 * 3600 * s, "2d2h"],
    [8 * 24 * 3600 * s, "8d"],
    [-2 * s, "<invalid>"],
  ];
  for (const [ms, want] of cases) assert.equal(humanDuration(ms), want, `${ms}ms`);
});

test("rfc1123z formats like Go time.RFC1123Z in UTC", () => {
  assert.equal(rfc1123z("2026-12-08T09:05:03Z"), "Tue, 08 Dec 2026 09:05:03 +0000");
});

test("tokenize handles quotes and escapes", () => {
  assert.deepEqual(tokenize(`kubectl run x --image=busybox -- sh -c "echo 'hi there'"`), [
    "kubectl", "run", "x", "--image=busybox", "--", "sh", "-c", "echo 'hi there'",
  ]);
  assert.deepEqual(tokenize(`a 'b c' d\\ e ""`), ["a", "b c", "d e", ""]);
});

test("parseFlags: long, short, clustered, = forms, dash args", () => {
  const spec = { namespace: { short: "n", type: "string" }, output: { short: "o", type: "string" }, all: { short: "A", type: "bool" }, replicas: { type: "int" } };
  const r = parseFlags(["get", "-nkube-system", "-o=wide", "-A", "--replicas", "3", "pods", "--", "x"], spec, "kubectl get");
  assert.equal(r.flags.namespace, "kube-system");
  assert.equal(r.flags.output, "wide");
  assert.equal(r.flags.all, true);
  assert.equal(r.flags.replicas, 3);
  assert.deepEqual(r.positional, ["get", "pods"]);
  assert.deepEqual(r.dashArgs, ["x"]);
  assert.throws(() => parseFlags(["--nope"], spec, "kubectl get"), /unknown flag: --nope/);
  assert.throws(() => parseFlags(["--replicas=x"], spec, "kubectl get"), /invalid argument "x"/);
});

test("label selectors: equality, set-based, existence", () => {
  const sel = parseSelector("app=web,tier!=db,env in (prod, staging),!legacy,team");
  assert.equal(matchesSelector(sel, { app: "web", env: "prod", team: "a" }), true);
  assert.equal(matchesSelector(sel, { app: "web", env: "dev", team: "a" }), false);
  assert.equal(matchesSelector(sel, { app: "web", env: "prod", team: "a", legacy: "1" }), false);
  assert.equal(matchesSelector(sel, { app: "web", env: "prod" }), false);
  assert.equal(formatLabelSelector({ matchLabels: { b: "2", a: "1" } }), "a=1,b=2");
});

test("quantities: canonical form and bytes", () => {
  assert.equal(canonicalQuantity("0.5"), "500m");
  assert.equal(canonicalQuantity("1000m"), "1");
  assert.equal(canonicalQuantity("1024Mi"), "1Gi");
  assert.equal(canonicalQuantity("128Mi"), "128Mi");
  assert.equal(parseQuantity("100Mi"), 100 * 1024 * 1024);
  assert.equal(parseQuantity("1G"), 1e9);
});

test("describeProbe formats like kubectl DescribeProbe", () => {
  assert.equal(
    describeProbe({ httpGet: { path: "/healthz", port: 8080 } }),
    "http-get http://:8080/healthz delay=0s timeout=1s period=10s #success=1 #failure=3",
  );
  assert.equal(
    describeProbe({ exec: { command: ["cat", "/tmp/healthy"] }, initialDelaySeconds: 5, periodSeconds: 5 }),
    "exec [cat /tmp/healthy] delay=5s timeout=1s period=5s #success=1 #failure=3",
  );
});
