// Level 6 "Requests and limits" of the Kubernetes course, checked against what a real cluster
// printed: kubectl on k3s v1.34.1 (rancher/k3s:v1.34.1-k3s1), two captures on 20 Dec 2026 (146 and
// 98 commands). The real cluster had one node and the simulator has three, so "0/1 nodes are
// available: 1 Insufficient memory" reads "0/3 … 3 …" here; names, addresses and ages are matched
// loosely; everything else is the real text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";
import { describeNode } from "../src/describe.js";

const pod = (name, resources, more = "", image = "nginx:1.25") => `apiVersion: v1
kind: Pod
metadata:
  name: ${name}
spec:
  containers:
  - name: ${name}
    image: ${image}
${more}${resources}`;
const res = (requests, limits) => {
  const block = (title, o) => (o ? `      ${title}:\n` + Object.entries(o).map(([k, v]) => `        ${k}: ${v}\n`).join("") : "");
  return requests || limits ? "    resources:\n" + block("requests", requests) + block("limits", limits) : "";
};
const deploy = (name, replicas, image, more, resources) => `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
spec:
  replicas: ${replicas}
  selector:
    matchLabels:
      app: ${name}
  template:
    metadata:
      labels:
        app: ${name}
    spec:
      containers:
      - name: ${name}
        image: ${image}
${more}        resources:
${resources}`;
const NG = "ghcr.io/colinianking/stress-ng";
const vm = (size) => `    args: ["--vm", "1", "--vm-bytes", "${size}"]\n`;
const FILES = {
  "web.yaml": pod("web", res({ cpu: "100m", memory: "64Mi" }, { cpu: "250m", memory: "128Mi" })),
  "web2.yaml": pod("web", res({ cpu: "100m", memory: "64Mi" }, { cpu: "250m", memory: "256Mi" })),
  "plain.yaml": pod("plain", ""),
  "fixed.yaml": pod("fixed", res(null, { cpu: "250m", memory: "128Mi" })),
  "half.yaml": pod("half", res(null, { memory: "128Mi" })),
  "reqonly.yaml": pod("reqonly", res({ cpu: "100m", memory: "64Mi" })),
  "units.yaml": pod("units", res({ cpu: "0.1", memory: "0.5Gi" }, { cpu: "1000m", memory: "1024Mi" })),
  "units2.yaml": pod("units2", res({ cpu: '"0.25"', memory: "128M" }, { cpu: "1.5", memory: "1G" })),
  "cpuonly.yaml": pod("cpuonly", res(null, { cpu: "500m" })),
  "zero.yaml": pod("zero", res({ cpu: "0", memory: "0" })),
  "reqabove.yaml": pod("bad", res({ memory: "256Mi" }, { memory: "128Mi" })),
  "cpuabove.yaml": pod("bad", res({ cpu: "500m", memory: "256Mi" }, { cpu: "250m", memory: "128Mi" })),
  "badunit.yaml": pod("bad", res(null, { memory: "128MB" })),
  "badspace.yaml": pod("bad", res(null, { memory: "128 Mi" })),
  "negative.yaml": pod("bad", res({ cpu: "-1" })),
  "unknownres.yaml": pod("bad", res({ ram: "128Mi" })),
  "typo.yaml": pod("bad", res(null, { memory: "128Mi" }).replace("limits:", "limit:")),
  "tiny.yaml": pod("tiny", res(null, { memory: "128m" })),
  "depbad.yaml": deploy("depbad", 1, "nginx:1.25", "", "          requests:\n            memory: 256Mi\n          limits:\n            memory: 128Mi\n"),
  "big.yaml": pod("big", res({ memory: "64Gi" })),
  "big2.yaml": pod("big", res({ memory: "64Mi" })),
  "hungry.yaml": pod("hungry", res({ cpu: "100", memory: "64Gi" })),
  "cores.yaml": pod("cores", res({ cpu: "100" })),
  "fill.yaml": deploy("fill", 4, "nginx:1.25", "", "          requests:\n            memory: 3Gi\n"),
  "extra.yaml": pod("extra", res({ memory: "2Gi" })),
  "hog.yaml": pod("hog", res(null, { memory: "100Mi" }), vm("250M"), NG),
  "hog2.yaml": pod("hog", res(null, { memory: "300Mi" }), vm("250M"), NG),
  "small.yaml": pod("small", res(null, { memory: "100Mi" }), vm("50M"), NG),
  "spin.yaml": pod("spin", res(null, { cpu: "100m" }), '    args: ["--cpu", "1"]\n', NG),
  "leak.yaml": pod("leak", res(null, { memory: "50Mi" }), '    command: ["tail", "/dev/zero"]\n', "busybox:1.36"),
  "cache.yaml": deploy("cache", 1, NG, '        args: ["--vm", "1", "--vm-bytes", "250M"]\n', "          limits:\n            memory: 100Mi\n"),
};
const AGE = "\\d+[smh](\\d+[sm])?";
const re = (s) => new RegExp(s);
const world = async () => {
  const sim = await createSimulation({ files: FILES });
  const run = (line) => sim.run(line);
  const out = async (line) => (await run(line)).stdout;
  const all = async (line) => {
    const r = await run(line);
    return r.parts.map((p) => p.text).join("");
  };
  return { sim, run, out, all, wait: (s) => sim.advance(s * 1000) };
};
const events = (text) => text.slice(text.indexOf("Events:"));
const FORBIDDEN =
  "spec: Forbidden: pod updates may not change fields other than `spec.containers[*].image`,`spec.initContainers[*].image`,`spec.activeDeadlineSeconds`,`spec.tolerations` (only additions to existing tolerations),`spec.terminationGracePeriodSeconds` (allow it to be set to 1 if it was previously negative)";
const QUANTITIES = "quantities must match the regular expression '^([+-]?[0-9.]+)([eEinumkKMGTP]*[-+]?[0-9]*)$'";
// the scheduler's sentence on the real, one-node cluster, with the simulator's three nodes written in
const noRoom = (reasons, tail) => `0/3 nodes are available: ${reasons}. no new claims to deallocate, preemption: 0/3 nodes are available: 3 ${tail}.`;
const NEVER = "Preemption is not helpful for scheduling";
const NO_VICTIMS = "No preemption victims found for incoming pod";

test("requests and limits in a pod: describe, one field, and the form a quantity is stored in", async () => {
  const { sim, out, wait } = await world();
  assert.equal(await out("kubectl apply -f web.yaml"), "pod/web created\n");
  await wait(25);
  assert.match(await out("kubectl get pod web"), re(`^NAME   READY   STATUS    RESTARTS   AGE\\nweb    1/1     Running   0          25s\\n$`));
  const d = await out("kubectl describe pod web");
  assert.ok(d.includes("    Restart Count:  0\n    Limits:\n      cpu:     250m\n      memory:  128Mi\n    Requests:\n      cpu:        100m\n      memory:     64Mi\n    Environment:  <none>\n"), d);
  assert.match(d, /\nQoS Class: +Burstable\n/);
  assert.equal(await out("kubectl get pod web -o jsonpath='{.spec.containers[0].resources}'"), '{"limits":{"cpu":"250m","memory":"128Mi"},"requests":{"cpu":"100m","memory":"64Mi"}}');
  assert.equal(await out("kubectl get pod web -o jsonpath='{.spec.containers[0].resources.limits.memory}'"), "128Mi");
  assert.equal(await out("kubectl get pod web -o jsonpath='{.spec.containers[0].resources.requests.cpu}'"), "100m");
  assert.equal(await out("kubectl get pod web -o jsonpath='{.status.qosClass}'"), "Burstable");
  assert.match(await out("kubectl get pod web -o yaml"), /\n {4}resources:\n {6}limits:\n {8}cpu: 250m\n {8}memory: 128Mi\n {6}requests:\n {8}cpu: 100m\n {8}memory: 64Mi\n/);
  // 0.1 -> 100m, 0.5Gi -> 512Mi, 1000m -> 1, 1024Mi -> 1Gi; "0.25" -> 250m, 1.5 -> 1500m; 128M and 1G stay
  await out("kubectl apply -f units.yaml");
  await out("kubectl apply -f units2.yaml");
  await wait(10);
  assert.equal(await out("kubectl get pod units -o jsonpath='{.spec.containers[0].resources}'"), '{"limits":{"cpu":"1","memory":"1Gi"},"requests":{"cpu":"100m","memory":"512Mi"}}');
  assert.equal(await out("kubectl get pod units2 -o jsonpath='{.spec.containers[0].resources}'"), '{"limits":{"cpu":"1500m","memory":"1G"},"requests":{"cpu":"250m","memory":"128M"}}');
  assert.ok((await out("kubectl describe pod units2")).includes("    Limits:\n      cpu:     1500m\n      memory:  1G\n    Requests:\n      cpu:        250m\n      memory:     128M\n"));
  // a running pod's limit cannot be changed (the real API server prints a diff after this line)
  assert.equal((await sim.run("kubectl apply -f web2.yaml")).stderr, `The Pod "web" is invalid: ${FORBIDDEN}\n`);
  assert.deepEqual(await sim.run("kubectl top pod"), { stdout: "", stderr: "error: Metrics API not available\n", code: 1 });
  assert.deepEqual(await sim.run("kubectl top node"), { stdout: "", stderr: "error: Metrics API not available\n", code: 1 });
  sim.close();
});

test("QoS classes: BestEffort, Burstable, Guaranteed; a limit without a request is its own request", async () => {
  const { sim, out, wait } = await world();
  for (const f of ["web", "plain", "fixed", "half", "reqonly", "units", "units2"]) await out(`kubectl apply -f ${f}.yaml`);
  await wait(10);
  const qos = (name) => out(`kubectl get pod ${name} -o jsonpath='{.status.qosClass}'`);
  const resources = (name) => out(`kubectl get pod ${name} -o jsonpath='{.spec.containers[0].resources}'`);
  assert.equal(await resources("plain"), "{}");
  assert.equal(await qos("plain"), "BestEffort");
  assert.equal(await resources("fixed"), '{"limits":{"cpu":"250m","memory":"128Mi"},"requests":{"cpu":"250m","memory":"128Mi"}}');
  assert.equal(await qos("fixed"), "Guaranteed");
  assert.equal(await resources("half"), '{"limits":{"memory":"128Mi"},"requests":{"memory":"128Mi"}}');
  assert.equal(await qos("half"), "Burstable");
  assert.equal(await resources("reqonly"), '{"requests":{"cpu":"100m","memory":"64Mi"}}');
  assert.equal(await qos("reqonly"), "Burstable");
  assert.equal(await qos("units2"), "Burstable");
  const plain = await out("kubectl describe pod plain");
  assert.ok(plain.includes("    Restart Count:  0\n    Environment:    <none>\n"), plain);
  assert.match(plain, /\nQoS Class: +BestEffort\n/);
  assert.match(await out("kubectl describe pod fixed"), /\nQoS Class: +Guaranteed\n/);
  assert.equal(
    await out("kubectl get pods -o custom-columns=NAME:.metadata.name,QOS:.status.qosClass"),
    "NAME      QOS\nfixed     Guaranteed\nhalf      Burstable\nplain     BestEffort\nreqonly   Burstable\nunits     Burstable\nunits2    Burstable\nweb       Burstable\n",
  );
  assert.equal(
    await out("kubectl get pods -o custom-columns=NAME:.metadata.name,CPU:.spec.containers[0].resources.requests.cpu,MEM:.spec.containers[0].resources.requests.memory"),
    "NAME      CPU      MEM\nfixed     250m     128Mi\nhalf      <none>   128Mi\nplain     <none>   <none>\nreqonly   100m     64Mi\nunits     100m     512Mi\nunits2    250m     128M\nweb       100m     64Mi\n",
  );
  // second capture: only a CPU limit; requests written as 0
  await out("kubectl apply -f cpuonly.yaml");
  await out("kubectl apply -f zero.yaml");
  await wait(10);
  assert.equal(await resources("cpuonly"), '{"limits":{"cpu":"500m"},"requests":{"cpu":"500m"}}');
  assert.equal(await qos("cpuonly"), "Burstable");
  assert.equal(await resources("zero"), '{"requests":{"cpu":"0","memory":"0"}}');
  assert.equal(await qos("zero"), "BestEffort");
  assert.deepEqual(await sim.run("kubectl get pods -o custom-columns=NAME"), { stdout: "", stderr: "error: unexpected custom-columns spec: NAME, expected <header>:<json-path-expr>\n", code: 1 });
  assert.deepEqual(await sim.run("kubectl get pods -o custom-columns="), { stdout: "", stderr: "error: custom-columns format specified but no custom columns given\n", code: 1 });
  sim.close();
});

test("what the API server refuses in requests and limits, and the one thing it only warns about", async () => {
  const { sim, run, all } = await world();
  const refused = async (file) => {
    const r = await run(`kubectl apply -f ${file}`);
    assert.equal(r.code, 1, file);
    assert.equal(r.stdout, "", file);
    return r.stderr;
  };
  assert.equal(await refused("reqabove.yaml"), 'The Pod "bad" is invalid: spec.containers[0].resources.requests: Invalid value: "256Mi": must be less than or equal to memory limit of 128Mi\n');
  assert.equal(
    await refused("cpuabove.yaml"),
    'The Pod "bad" is invalid: \n* spec.containers[0].resources.requests: Invalid value: "500m": must be less than or equal to cpu limit of 250m\n* spec.containers[0].resources.requests: Invalid value: "256Mi": must be less than or equal to memory limit of 128Mi\n',
  );
  assert.equal(await refused("badunit.yaml"), `Error from server (BadRequest): error when creating "badunit.yaml": Pod in version "v1" cannot be handled as a Pod: ${QUANTITIES}\n`);
  assert.equal(await refused("badspace.yaml"), `Error from server (BadRequest): error when creating "badspace.yaml": Pod in version "v1" cannot be handled as a Pod: ${QUANTITIES}\n`);
  assert.equal(await refused("negative.yaml"), 'The Pod "bad" is invalid: spec.containers[0].resources.requests[cpu]: Invalid value: "-1": must be greater than or equal to 0\n');
  assert.equal(
    await refused("unknownres.yaml"),
    'The Pod "bad" is invalid: \n* spec.containers[0].resources.requests[ram]: Invalid value: "ram": must be a standard resource type or fully qualified\n* spec.containers[0].resources.requests[ram]: Invalid value: "ram": must be a standard resource for containers\n',
  );
  assert.equal(await refused("typo.yaml"), 'Error from server (BadRequest): error when creating "typo.yaml": Pod in version "v1" cannot be handled as a Pod: strict decoding error: unknown field "spec.containers[0].resources.limit"\n');
  assert.equal(await refused("depbad.yaml"), 'The Deployment "depbad" is invalid: spec.template.spec.containers[0].resources.requests: Invalid value: "256Mi": must be less than or equal to memory limit of 128Mi\n');
  assert.equal((await run("kubectl get pods")).stderr, "No resources found in default namespace.\n");
  // 128m is 0.128 of a byte: accepted, with two warnings printed before "created"
  assert.equal(
    await all("kubectl apply -f tiny.yaml"),
    'Warning: spec.containers[0].resources.limits[memory]: fractional byte value "128m" is invalid, must be an integer\nWarning: spec.containers[0].resources.requests[memory]: fractional byte value "128m" is invalid, must be an integer\npod/tiny created\n',
  );
  assert.equal((await run("kubectl get pod tiny -o jsonpath='{.spec.containers[0].resources}'")).stdout, '{"limits":{"memory":"128m"},"requests":{"memory":"128m"}}');
  sim.close();
});

test("a pod that asks for more than any node has stays Pending, and says why", async () => {
  const { sim, run, out, wait } = await world();
  assert.equal(await out("kubectl apply -f big.yaml"), "pod/big created\n");
  await wait(8);
  assert.equal(await out("kubectl get pod big"), "NAME   READY   STATUS    RESTARTS   AGE\nbig    0/1     Pending   0          8s\n");
  assert.equal(await out("kubectl get pod big -o wide"), "NAME   READY   STATUS    RESTARTS   AGE   IP       NODE     NOMINATED NODE   READINESS GATES\nbig    0/1     Pending   0          8s    <none>   <none>   <none>           <none>\n");
  const d = await out("kubectl describe pod big");
  assert.ok(d.includes("Node:             <none>\nLabels:           <none>\nAnnotations:      <none>\nStatus:           Pending\nIP:               \nIPs:              <none>\nContainers:\n  big:\n    Image:      nginx:1.25\n    Port:       <none>\n    Host Port:  <none>\n    Requests:\n      memory:     64Gi\n    Environment:  <none>\n"), d);
  assert.ok(d.includes("Conditions:\n  Type           Status\n  PodScheduled   False \n"), d);
  const sentence = noRoom("3 Insufficient memory", NEVER);
  assert.match(events(d), re(`^Events:\\n  Type     Reason            Age   From               Message\\n  ----     ------            ----  ----               -------\\n  Warning  FailedScheduling  8s    default-scheduler  ${sentence.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\n$`));
  assert.equal(await out("kubectl get events --field-selector involvedObject.name=big"), `LAST SEEN   TYPE      REASON             OBJECT    MESSAGE\n8s          Warning   FailedScheduling   pod/big   ${sentence}\n`);
  assert.equal(await out("kubectl get pod big -o jsonpath='{.status.phase}'"), "Pending");
  assert.equal(await out("kubectl get pod big -o jsonpath='{.status.conditions[0].reason}'"), "Unschedulable");
  assert.equal(await out("kubectl get pod big -o jsonpath='{.status.conditions[0].message}'"), sentence);
  assert.equal(await out("kubectl get pod big -o jsonpath='{.spec.nodeName}'"), "");
  // no node, so no container and no kubelet: logs print nothing and exit 0, exec is refused
  assert.deepEqual(await run("kubectl logs big"), { stdout: "", stderr: "", code: 0 });
  assert.deepEqual(await run("kubectl exec big -- ls"), { stdout: "", stderr: "Error from server (BadRequest): pod big does not have a host assigned\n", code: 1 });
  await out("kubectl apply -f hungry.yaml");
  await out("kubectl apply -f cores.yaml");
  await wait(8);
  assert.match(await out("kubectl get pods"), re(`^NAME     READY   STATUS    RESTARTS   AGE\\nbig      0/1     Pending   0          ${AGE}\\ncores    0/1     Pending   0          8s\\nhungry   0/1     Pending   0          8s\\n$`));
  assert.ok((await out("kubectl describe pod hungry")).includes(noRoom("3 Insufficient cpu, 3 Insufficient memory", NEVER)));
  assert.ok((await out("kubectl describe pod cores")).includes(noRoom("3 Insufficient cpu", NEVER)));
  // one minute later the scheduler has said it once, not again (real: one event at 61 s)
  await wait(50);
  assert.match(events(await out("kubectl describe pod big")), /^Events:\n.*\n.*\n {2}Warning {2}FailedScheduling {2}\d+s +default-scheduler .*\n$/);
  // a Pending pod is gone the moment it is deleted; the same name with a request a node can hold runs
  assert.equal(await out("kubectl delete pod hungry cores"), 'pod "hungry" deleted from default namespace\npod "cores" deleted from default namespace\n');
  assert.equal(await out("kubectl delete pod big"), 'pod "big" deleted from default namespace\n');
  assert.equal(await out("kubectl apply -f big2.yaml"), "pod/big created\n");
  await wait(8);
  assert.equal(await out("kubectl get pod big"), "NAME   READY   STATUS    RESTARTS   AGE\nbig    1/1     Running   0          8s\n");
  sim.close();
});

test("requests add up per node; a pod that waits starts by itself when room appears", async () => {
  const { sim, run, out, wait } = await world();
  // three nodes of 3987348Ki: four pods asking for 3Gi each are one too many
  assert.equal(await out("kubectl apply -f fill.yaml"), "deployment.apps/fill created\n");
  await wait(12);
  assert.equal(await out("kubectl get deploy fill"), "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nfill   3/4     4            3           12s\n");
  const pods = (await out("kubectl get pods -l app=fill")).trim().split("\n").slice(1);
  assert.equal(pods.filter((l) => /1\/1 +Running +0 +12s$/.test(l)).length, 3);
  assert.equal(pods.filter((l) => /0\/1 +Pending +0 +12s$/.test(l)).length, 1);
  // real, one node, two pods: Waiting for deployment "fill" rollout to finish: 1 of 2 updated replicas are available...
  assert.deepEqual(await run("kubectl rollout status deployment fill --timeout=5s"), {
    stdout: 'Waiting for deployment "fill" rollout to finish: 3 of 4 updated replicas are available...\n',
    stderr: "error: timed out waiting for the condition\n",
    code: 1,
  });
  const d = await out("kubectl describe deploy fill");
  assert.match(d, /\nReplicas: +4 desired \| 4 updated \| 4 total \| 3 available \| 1 unavailable\n/);
  assert.ok(d.includes("    Host Port:  <none>\n    Requests:\n      memory:      3Gi\n    Environment:   <none>\n"), d);
  // room on no node, but an empty node could hold it: nobody to evict
  const waiting = await out("kubectl get events --field-selector reason=FailedScheduling");
  assert.match(waiting, re(`^LAST SEEN   TYPE      REASON             OBJECT +MESSAGE\\n${AGE} +Warning   FailedScheduling   pod/fill-[a-z0-9]+-[a-z0-9]{5}   0/3 nodes are available: 3 Insufficient memory\\. no new claims to deallocate, preemption: 0/3 nodes are available: 3 ${NO_VICTIMS}\\.\\n$`));
  // scaling down takes the pod that never started
  assert.equal(await out("kubectl scale deployment fill --replicas=3"), "deployment.apps/fill scaled\n");
  await wait(6);
  assert.match(await out("kubectl get deploy fill"), /\nfill {3}3\/3 {5}3 {12}3 {11}\d+s\n$/);
  assert.ok(!/Pending/.test(await out("kubectl get pods -l app=fill")));
  // a fourth pod asks for 2Gi: no node has it left; one pod of fill gone, and it starts by itself
  await out("kubectl apply -f extra.yaml");
  await wait(8);
  assert.equal(await out("kubectl get pod extra"), "NAME    READY   STATUS    RESTARTS   AGE\nextra   0/1     Pending   0          8s\n");
  await out("kubectl scale deployment fill --replicas=2");
  await wait(3);
  // real: a waiting pod was Running 3 s after the pod in its way was deleted
  assert.match(await out("kubectl get pod extra"), /\nextra {3}1\/1 {5}Running {3}0 {10}1[01]s\n$/);
  const ev = await out("kubectl get events --field-selector involvedObject.name=extra");
  assert.match(ev, re(`^LAST SEEN   TYPE      REASON             OBJECT      MESSAGE\\n${AGE} +Warning   FailedScheduling   pod/extra   0/3 nodes are available: 3 Insufficient memory\\. no new claims to deallocate, preemption: 0/3 nodes are available: 3 ${NO_VICTIMS}\\.\\n${AGE} +Normal    Scheduled          pod/extra   Successfully assigned default/extra to node-\\d\\n`));
  sim.close();
});

test("describe node: capacity, the pods on it, and what their requests and limits add up to", async () => {
  // The real node, 20 Dec 2026, with the seven pods of the first capture and coredns on it.
  const at = "2026-12-20T04:04:10Z";
  const mk = (namespace, name, requests, limits, age) => ({
    metadata: { namespace, name, creationTimestamp: new Date(Date.parse(at) - age * 1000).toISOString() },
    spec: { nodeName: "n", containers: [{ name, resources: { ...(requests ? { requests } : {}), ...(limits ? { limits } : {}) } }] },
  });
  const pods = [
    mk("default", "fixed", { cpu: "250m", memory: "128Mi" }, { cpu: "250m", memory: "128Mi" }, 15),
    mk("default", "half", { memory: "128Mi" }, { memory: "128Mi" }, 15),
    mk("default", "plain", null, null, 16),
    mk("default", "reqonly", { cpu: "100m", memory: "64Mi" }, null, 14),
    mk("default", "units", { cpu: "100m", memory: "512Mi" }, { cpu: "1", memory: "1Gi" }, 14),
    mk("default", "units2", { cpu: "250m", memory: "128M" }, { cpu: "1500m", memory: "1G" }, 13),
    mk("default", "web", { cpu: "100m", memory: "64Mi" }, { cpu: "250m", memory: "128Mi" }, 42),
    mk("kube-system", "coredns-7896679cc-kndll", { cpu: "100m", memory: "70Mi" }, { memory: "170Mi" }, 53),
  ];
  const quantities = { cpu: "2", "ephemeral-storage": "63911928Ki", "hugepages-1Gi": "0", "hugepages-2Mi": "0", memory: "3987348Ki", pods: "110" };
  const node = { metadata: { name: "n", creationTimestamp: "2026-12-20T04:03:13Z" }, spec: { podCIDR: "10.42.0.0/24" }, status: { capacity: quantities, allocatable: { ...quantities, "ephemeral-storage": "62173523510" }, addresses: [{ type: "InternalIP", address: "172.17.0.2" }] } };
  const text = describeNode(node, pods, [], Date.parse(at));
  const real = `Non-terminated Pods:          (8 in total)
  Namespace                   Name                       CPU Requests  CPU Limits   Memory Requests  Memory Limits  Age
  ---------                   ----                       ------------  ----------   ---------------  -------------  ---
  default                     fixed                      250m (12%)    250m (12%)   128Mi (3%)       128Mi (3%)     15s
  default                     half                       0 (0%)        0 (0%)       128Mi (3%)       128Mi (3%)     15s
  default                     plain                      0 (0%)        0 (0%)       0 (0%)           0 (0%)         16s
  default                     reqonly                    100m (5%)     0 (0%)       64Mi (1%)        0 (0%)         14s
  default                     units                      100m (5%)     1 (50%)      512Mi (13%)      1Gi (26%)      14s
  default                     units2                     250m (12%)    1500m (75%)  128M (3%)        1G (24%)       13s
  default                     web                        100m (5%)     250m (12%)   64Mi (1%)        128Mi (3%)     42s
  kube-system                 coredns-7896679cc-kndll    100m (5%)     0 (0%)       70Mi (1%)        170Mi (4%)     53s
Allocated resources:
  (Total limits may be over 100 percent, i.e., overcommitted.)
  Resource           Requests         Limits
  --------           --------         ------
  cpu                900m (45%)       3 (150%)
  memory             1114184Ki (27%)  2654652928 (65%)
  ephemeral-storage  0 (0%)           0 (0%)
`;
  assert.ok(text.includes(real), text);
  assert.ok(text.includes("Capacity:\n  cpu:                2\n  ephemeral-storage:  63911928Ki\n  hugepages-1Gi:      0\n  hugepages-2Mi:      0\n  memory:             3987348Ki\n  pods:               110\nAllocatable:\n  cpu:                2\n  ephemeral-storage:  62173523510\n"), text);
  // and in a cluster: a node of the simulator is that machine
  const { sim, out, wait } = await world();
  assert.equal(await out("kubectl get node node-1 -o jsonpath='{.status.allocatable.memory}'"), "3987348Ki");
  assert.equal(await out("kubectl get node node-1 -o jsonpath='{.status.allocatable.cpu}'"), "2");
  assert.equal(await out("kubectl get node node-1 -o jsonpath='{.status.capacity.pods}'"), "110");
  assert.equal(await out("kubectl get nodes -o custom-columns=NAME:.metadata.name,CPU:.status.allocatable.cpu,MEMORY:.status.allocatable.memory"), "NAME     CPU   MEMORY\nnode-1   2     3987348Ki\nnode-2   2     3987348Ki\nnode-3   2     3987348Ki\n");
  await out("kubectl apply -f web.yaml");
  await wait(20);
  const nodeName = await out("kubectl get pod web -o jsonpath='{.spec.nodeName}'");
  const d = await out(`kubectl describe node ${nodeName}`);
  assert.match(d, /\n {2}default {21}web +100m \(5%\) +250m \(12%\) +64Mi \(1%\) +128Mi \(3%\) +20s\n/);
  assert.match(d, /\n {2}cpu {16}100m \(5%\) +250m \(12%\)\n {2}memory {13}64Mi \(1%\) +128Mi \(3%\)\n/);
  sim.close();
});

test("kubectl set resources: what it prints, what it keeps, what it refuses", async () => {
  const { sim, run, out, wait } = await world();
  await out("kubectl create deployment shop --image=nginx:1.25 --replicas=2");
  await wait(8);
  const resources = () => out("kubectl get deploy shop -o jsonpath='{.spec.template.spec.containers[0].resources}'");
  assert.equal(await out("kubectl set resources deployment shop --limits=cpu=200m,memory=128Mi --requests=cpu=100m,memory=64Mi"), "deployment.apps/shop resource requirements updated\n");
  assert.match(await out("kubectl rollout status deployment shop"), /deployment "shop" successfully rolled out\n$/);
  assert.equal(await resources(), '{"limits":{"cpu":"200m","memory":"128Mi"},"requests":{"cpu":"100m","memory":"64Mi"}}');
  assert.ok((await out("kubectl describe deploy shop")).includes("    Host Port:  <none>\n    Limits:\n      cpu:     200m\n      memory:  128Mi\n    Requests:\n      cpu:         100m\n      memory:      64Mi\n    Environment:   <none>\n"));
  assert.equal(await out("kubectl rollout history deployment shop"), "deployment.apps/shop \nREVISION  CHANGE-CAUSE\n1         <none>\n2         <none>\n\n");
  // the same again: nothing changes, nothing is printed
  assert.deepEqual(await run("kubectl set resources deployment shop --limits=cpu=200m,memory=128Mi --requests=cpu=100m,memory=64Mi"), { stdout: "", stderr: "", code: 0 });
  // one figure named: the others stay
  assert.equal(await out("kubectl set resources deployment shop --limits=memory=256Mi"), "deployment.apps/shop resource requirements updated\n");
  await out("kubectl rollout status deployment shop");
  assert.equal(await resources(), '{"limits":{"cpu":"200m","memory":"256Mi"},"requests":{"cpu":"100m","memory":"64Mi"}}');
  const err = async (line) => (await run(line)).stderr;
  assert.equal(
    await err("kubectl set resources deployment shop --requests=memory=512Mi"),
    'error: failed to patch resources update to pod template Deployment.apps "shop" is invalid: spec.template.spec.containers[0].resources.requests: Invalid value: "512Mi": must be less than or equal to memory limit of 256Mi\n',
  );
  assert.equal(await err("kubectl set resources deployment shop --limits=memory=128MB"), `error: ${QUANTITIES}\n`);
  assert.equal(await err("kubectl set resources deployment shop"), "error: you must specify an update to requests or limits (in the form of --requests/--limits)\n");
  assert.equal(await err("kubectl set resources deployment nope --limits=memory=128Mi"), 'Error from server (NotFound): deployments.apps "nope" not found\n');
  assert.equal(await err("kubectl set resources deployment shop -c nope --limits=memory=128Mi"), "error: unable to find container named nope\n");
  // a request no node can hold: the rollout stops at its first new pod, the old ones keep running
  assert.equal(await out("kubectl set resources deployment/shop --limits=memory=64Gi --requests=memory=64Gi"), "deployment.apps/shop resource requirements updated\n");
  await wait(10);
  const pods = (await out("kubectl get pods -l app=shop")).trim().split("\n").slice(1);
  assert.equal(pods.filter((l) => /0\/1 +Pending/.test(l)).length, 1);
  assert.equal(pods.filter((l) => /1\/1 +Running/.test(l)).length, 2);
  assert.deepEqual(await run("kubectl rollout status deployment shop --timeout=5s"), {
    stdout: 'Waiting for deployment "shop" rollout to finish: 1 out of 2 new replicas have been updated...\n',
    stderr: "error: timed out waiting for the condition\n",
    code: 1,
  });
  assert.match(await out("kubectl get deploy shop"), /\nshop {3}2\/2 {5}1 {12}2 /);
  assert.equal(await out("kubectl rollout undo deployment shop"), "deployment.apps/shop rolled back\n");
  await wait(8);
  assert.equal(await out("kubectl rollout status deployment shop"), 'deployment "shop" successfully rolled out\n');
  assert.equal(await resources(), '{"limits":{"cpu":"200m","memory":"256Mi"},"requests":{"cpu":"100m","memory":"64Mi"}}');
  // a pod: the same value says nothing, another one is refused (the real answer goes on with a diff)
  await out("kubectl apply -f web.yaml");
  await wait(10);
  assert.deepEqual(await run("kubectl set resources pod web --limits=memory=128Mi"), { stdout: "", stderr: "", code: 0 });
  assert.equal(await err("kubectl set resources pod web --limits=memory=256Mi"), `error: failed to patch resources update to pod template Pod "web" is invalid: ${FORBIDDEN}\n`);
  sim.close();
});

test("over its memory limit a container is OOMKilled, exit code 137, and restarted; under it, it runs", async () => {
  const { sim, run, out, wait } = await world();
  await out("kubectl apply -f hog.yaml");
  await out("kubectl apply -f leak.yaml");
  await wait(25);
  // real, at 26 s: hog CrashLoopBackOff 1 (15s ago), leak OOMKilled 2 (20s ago). Between two
  // tries a real pod shows either word; the simulator shows CrashLoopBackOff.
  assert.match(await out("kubectl get pod hog"), re(`^NAME   READY   STATUS +RESTARTS +AGE\\nhog    0/1     (CrashLoopBackOff|OOMKilled) +[12] \\(${AGE} ago\\) +25s\\n$`));
  assert.match(await out("kubectl get pod leak"), re(`\\nleak   0/1     (CrashLoopBackOff|OOMKilled) +[12] \\(${AGE} ago\\) +25s\\n$`));
  const d = await out("kubectl describe pod hog");
  assert.ok(d.includes(`    Image:          ${NG}\n`) || d.includes(`    Image:         ${NG}\n`), d);
  assert.match(d, /\n {4}Args:\n {6}--vm\n {6}1\n {6}--vm-bytes\n {6}250M\n/);
  // The kill comes a moment after the start: the same second in the four real samples. Here it
  // is the same second or the next, depending on where in a second the simulated clock began
  // (this line asked for the same second and failed on 21 Dec 2026 with 03:36:08 and 03:36:09).
  const last = /\n {4}Last State: {5}Terminated\n {6}Reason: {7}OOMKilled\n {6}Exit Code: {4}137\n {6}Started: {6}(.*)\n {6}Finished: {5}(.*)\n/.exec(d);
  assert.ok(last, d);
  assert.ok([0, 1000].includes(Date.parse(last[2]) - Date.parse(last[1])), `${last[1]} -> ${last[2]}`);
  assert.match(d, /\n {4}Limits:\n {6}memory: {2}100Mi\n {4}Requests:\n {6}memory: {5}100Mi\n/);
  const state = (name, field) => out(`kubectl get pod ${name} -o jsonpath='{.status.containerStatuses[0].lastState.terminated.${field}}'`);
  assert.equal(await state("hog", "reason"), "OOMKilled");
  assert.equal(await state("hog", "exitCode"), "137");
  assert.equal(await state("leak", "reason"), "OOMKilled");
  assert.equal(await state("leak", "exitCode"), "137");
  assert.equal(await out("kubectl get pod hog -o jsonpath='{.status.qosClass}'"), "Burstable");
  // the log says nothing about the kill. A real log has two more lines, from the worker, with
  // figures of the machine ("using 250MB per stressor instance (total 250MB of 260.07MB available memory)").
  const log = "stress-ng: info:  [1] defaulting to a 1 day run per stressor\nstress-ng: info:  [1] dispatching hogs: 1 vm\n";
  assert.equal(await out("kubectl logs hog --previous"), log);
  assert.deepEqual(await run("kubectl logs leak"), { stdout: "", stderr: "", code: 0 });
  await wait(30);
  assert.match(await out("kubectl get events --field-selector involvedObject.name=leak"), /Warning {3}BackOff {5}pod\/leak {3}Back-off restarting failed container leak in pod leak_default\(.+\)\n/);
  // more memory: not on the running pod; delete it and apply the file
  assert.equal((await run("kubectl apply -f hog2.yaml")).stderr, `The Pod "hog" is invalid: ${FORBIDDEN}\n`);
  await out("kubectl delete pod hog --now");
  await out("kubectl delete pod leak --now");
  assert.equal(await out("kubectl apply -f hog2.yaml"), "pod/hog created\n");
  await wait(20);
  assert.equal(await out("kubectl get pod hog"), "NAME   READY   STATUS    RESTARTS   AGE\nhog    1/1     Running   0          20s\n");
  assert.equal(await out("kubectl logs hog"), log);
  await out("kubectl delete pod hog --now");
  // 50M under a 100Mi limit runs; a core spun under a 100m CPU limit is slowed down, not killed
  await out("kubectl apply -f small.yaml");
  await out("kubectl apply -f spin.yaml");
  await wait(25);
  assert.equal(await out("kubectl get pods"), "NAME    READY   STATUS    RESTARTS   AGE\nsmall   1/1     Running   0          25s\nspin    1/1     Running   0          25s\n");
  assert.equal(await out("kubectl logs spin"), "stress-ng: info:  [1] defaulting to a 1 day run per stressor\nstress-ng: info:  [1] dispatching hogs: 1 cpu\n");
  assert.match(await out("kubectl describe pod spin"), /\n {4}Limits:\n {6}cpu: {2}100m\n {4}Requests:\n {6}cpu: {8}100m\n/);
  assert.equal(await out("kubectl get pod spin -o jsonpath='{.status.qosClass}'"), "Burstable");
  sim.close();
});

test("a Deployment whose pods are killed for memory: raise the limit and it rolls out", async () => {
  const { sim, run, out, wait } = await world();
  await out("kubectl apply -f cache.yaml");
  await wait(30);
  assert.equal(await out("kubectl get deploy cache"), "NAME    READY   UP-TO-DATE   AVAILABLE   AGE\ncache   0/1     1            0           30s\n");
  assert.match(await out("kubectl get pods -l app=cache"), re(`\\ncache-[a-z0-9]+-[a-z0-9]{5}   0/1     (OOMKilled|CrashLoopBackOff) +[23] \\(${AGE} ago\\) +30s\\n$`));
  assert.deepEqual(await run("kubectl rollout status deployment cache --timeout=5s"), {
    stdout: 'Waiting for deployment "cache" rollout to finish: 0 of 1 updated replicas are available...\n',
    stderr: "error: timed out waiting for the condition\n",
    code: 1,
  });
  assert.equal(await out("kubectl set resources deployment cache --limits=memory=300Mi"), "deployment.apps/cache resource requirements updated\n");
  await wait(20);
  assert.equal(await out("kubectl rollout status deployment cache"), 'deployment "cache" successfully rolled out\n');
  assert.match(await out("kubectl get pods -l app=cache"), re(`^NAME +READY   STATUS    RESTARTS   AGE\\ncache-[a-z0-9]+-[a-z0-9]{5}   1/1     Running   0          ${AGE}\\n$`));
  assert.match(await out("kubectl get deploy cache"), /\ncache {3}1\/1 {5}1 {12}1 /);
  // the template keeps what was written: no request is filled in there, only in its pods
  assert.equal(await out("kubectl get deploy cache -o jsonpath='{.spec.template.spec.containers[0].resources}'"), '{"limits":{"memory":"300Mi"}}');
  const name = (await out("kubectl get pods -l app=cache -o name")).trim();
  assert.equal(await out(`kubectl get ${name} -o jsonpath='{.spec.containers[0].resources}'`), '{"limits":{"memory":"300Mi"},"requests":{"memory":"300Mi"}}');
  sim.close();
});
