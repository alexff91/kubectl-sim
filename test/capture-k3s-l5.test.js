// Level 5 "Probes" of the Kubernetes course, checked against what a real cluster printed:
// kubectl on k3s v1.34.1 (rancher/k3s:v1.34.1-k3s1), two captures on 19 Dec 2026 (140 and 64
// commands). Addresses, ages and name suffixes differ between a real cluster and the simulator, so
// those parts are matched loosely; everything else is the real text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";

const probePod = (name, image, probes, extra = "") => `apiVersion: v1
kind: Pod
metadata:
  name: ${name}
  labels:
    app: ${name}
spec:
  containers:
  - name: ${name}
    image: ${image}
${extra}${probes}`;
const http = (kind, path, more = "") => `    ${kind}:\n      httpGet:\n        path: ${path}\n        port: 80\n${more}`;
const SLEEP = '    command: ["sleep", "3600"]\n';
const shop = (image, path, more = "") => `apiVersion: apps/v1
kind: Deployment
metadata:
  name: shop
spec:
  replicas: 2
${more}  selector:
    matchLabels:
      app: shop
  template:
    metadata:
      labels:
        app: shop
    spec:
      containers:
      - name: shop
        image: ${image}
        readinessProbe:
          httpGet:
            path: ${path}
            port: 80
          periodSeconds: 5
`;
const FILES = {
  "ready.yaml": probePod("web", "nginx:1.25", http("readinessProbe", "/")),
  "notready.yaml": probePod("api", "nginx:1.25", http("readinessProbe", "/healthz", "      periodSeconds: 5\n")),
  "notready-fixed.yaml": probePod("api", "nginx:1.25", http("readinessProbe", "/", "      periodSeconds: 5\n")),
  "execready.yaml": probePod("worker", "busybox:1.36", '    readinessProbe:\n      exec:\n        command: ["cat", "/tmp/ready"]\n      periodSeconds: 5\n', SLEEP),
  "live.yaml": probePod("live", "nginx:1.25", http("livenessProbe", "/", "      periodSeconds: 5\n")),
  "loop.yaml": probePod("loop", "nginx:1.25", http("livenessProbe", "/healthz", "      periodSeconds: 3\n      failureThreshold: 2\n")),
  "tcp.yaml": probePod("tcp", "nginx:1.25", "    livenessProbe:\n      tcpSocket:\n        port: 80\n      initialDelaySeconds: 5\n      periodSeconds: 5\n    readinessProbe:\n      tcpSocket:\n        port: 8080\n      periodSeconds: 5\n"),
  "sleeper.yaml": probePod("sleeper", "busybox:1.36", '    livenessProbe:\n      exec:\n        command: ["cat", "/tmp/healthy"]\n      initialDelaySeconds: 10\n      periodSeconds: 5\n      failureThreshold: 2\n', SLEEP),
  "named.yaml": probePod(
    "named",
    "nginx:1.25",
    "    startupProbe:\n      httpGet:\n        path: /\n        port: http\n      periodSeconds: 2\n      failureThreshold: 30\n    livenessProbe:\n      httpGet:\n        path: /\n        port: http\n    readinessProbe:\n      httpGet:\n        path: /index.html\n        port: http\n      initialDelaySeconds: 3\n      timeoutSeconds: 2\n      successThreshold: 2\n      failureThreshold: 5\n",
    "    ports:\n    - name: http\n      containerPort: 80\n",
  ),
  "odd.yaml": probePod("odd", "nginx:1.25", "    readinessProbe:\n      httpGet:\n        path: healthz\n        port: web\n      periodSeconds: 5\n"),
  "slow.yaml": probePod("slow", "nginx:1.25", http("readinessProbe", "/", "      initialDelaySeconds: 20\n      periodSeconds: 5\n")),
  "bad-two.yaml": probePod("bad", "nginx:1.25", http("readinessProbe", "/", "      tcpSocket:\n        port: 80\n")),
  "bad-none.yaml": probePod("bad", "nginx:1.25", "    readinessProbe:\n      periodSeconds: 5\n"),
  "bad-succ.yaml": probePod("bad", "nginx:1.25", http("livenessProbe", "/", "      successThreshold: 2\n")),
  "bad-period.yaml": probePod("bad", "nginx:1.25", http("readinessProbe", "/", "      periodSeconds: -5\n")),
  "bad-port.yaml": probePod("bad", "nginx:1.25", "    readinessProbe:\n      httpGet:\n        path: /\n        port: 0\n"),
  "bad-noport.yaml": probePod("bad", "nginx:1.25", "    readinessProbe:\n      httpGet:\n        path: /\n"),
  "bad-field.yaml": probePod("bad", "nginx:1.25", "    readinessProbe:\n      httpget:\n        path: /\n        port: 80\n"),
  "bad-lower.yaml": probePod("bad", "nginx:1.25", http("livenessProbe", "/", "      periodseconds: 5\n")),
  "bad-place.yaml": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: bad\nspec:\n  readinessProbe:\n    httpGet:\n      path: /\n      port: 80\n  containers:\n  - name: bad\n    image: nginx:1.25\n",
  "bad-nocmd.yaml": probePod("bad", "nginx:1.25", "    readinessProbe:\n      exec:\n        command: []\n"),
  "nopath.yaml": probePod("nopath", "nginx:1.25", "    readinessProbe:\n      httpGet:\n        port: 80\n"),
  "dep-bad.yaml": shop("nginx:1.25", "/").replace("          periodSeconds: 5\n", "          tcpSocket:\n            port: 70000\n").replace("readinessProbe:\n          httpGet:\n            path: /\n            port: 80\n", "livenessProbe:\n          httpGet:\n            path: /\n            port: 80\n          successThreshold: 3\n        readinessProbe:\n"),
  "dep-field.yaml": shop("nginx:1.25", "/").replace("periodSeconds: 5", "initialDelay: 5"),
  "shop-v1.yaml": shop("nginx:1.25", "/"),
  "shop-v2.yaml": shop("nginx:1.26", "/healthz"),
  "shop-v3.yaml": shop("nginx:1.27", "/healthz", "  progressDeadlineSeconds: 20\n"),
  "pair.yaml": shop("nginx:1.25", "/ready").replaceAll("shop", "pair"),
};
const AGE = "\\d+[smh](\\d+[sm])?";
const IP = "\\d+\\.\\d+\\.\\d+\\.\\d+";
const re = (s) => new RegExp(s);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const world = async () => {
  const sim = await createSimulation({ files: FILES });
  const run = (line) => sim.run(line);
  const out = async (line) => (await run(line)).stdout;
  return { sim, run, out, wait: (s) => sim.advance(s * 1000) };
};
const CLIENT = "kubectl run client --image=busybox:1.36 --command -- sleep 3600";
const events = (text) => text.slice(text.indexOf("Events:"));

test("a readiness probe that passes: READY 1/1, the probe in describe, the kubelet in nginx's log", async () => {
  const { sim, out, wait } = await world();
  assert.equal(await out("kubectl apply -f ready.yaml"), "pod/web created\n");
  assert.equal(await out("kubectl get pod web"), "NAME   READY   STATUS              RESTARTS   AGE\nweb    0/1     ContainerCreating   0          0s\n");
  await wait(20);
  assert.equal(await out("kubectl get pod web"), "NAME   READY   STATUS    RESTARTS   AGE\nweb    1/1     Running   0          20s\n");
  assert.match(await out("kubectl describe pod web"), /\n {4}Ready: {10}True\n {4}Restart Count: {2}0\n {4}Readiness: {6}http-get http:\/\/:80\/ delay=0s timeout=1s period=10s #success=1 #failure=3\n/);
  // the API server fills in the four numbers; a map prints with its keys in alphabetical order
  assert.equal(await out("kubectl get pod web -o jsonpath='{.spec.containers[0].readinessProbe}'"), '{"failureThreshold":3,"httpGet":{"path":"/","port":80,"scheme":"HTTP"},"periodSeconds":10,"successThreshold":1,"timeoutSeconds":1}');
  assert.equal(await out("kubectl get pod web -o jsonpath='{.status.containerStatuses[0].ready}'"), "true");
  assert.equal(await out(`kubectl get pod web -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}'`), "True");
  // real: 10.42.0.1 - - [19/Dec/2026:03:05:20 +0000] "GET / HTTP/1.1" 200 615 "-" "kube-probe/1.34" "-"  (the node, not the pod)
  const log = (await out("kubectl logs web")).trim().split("\n").at(-1);
  assert.match(log, re(`^192\\.168\\.1\\.\\d+ - - \\[\\d\\d/\\w{3}/\\d{4}:\\d\\d:\\d\\d:\\d\\d \\+0000\\] "GET / HTTP/1\\.1" 200 615 "-" "kube-probe/1\\.34" "-"$`));
  sim.close();
});

test("a readiness probe that fails: Running, 0/1, no restart, out of the Service, and still reachable by its own address", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f notready.yaml");
  await wait(20);
  assert.equal(await out("kubectl get pod api"), "NAME   READY   STATUS    RESTARTS   AGE\napi    0/1     Running   0          20s\n");
  const d = await out("kubectl describe pod api");
  assert.match(d, /\n {4}Readiness: {6}http-get http:\/\/:80\/healthz delay=0s timeout=1s period=5s #success=1 #failure=3\n/);
  assert.match(events(d), re(`\\n  Warning  Unhealthy  ${AGE} \\(x\\d+ over ${AGE}\\)  kubelet            Readiness probe failed: HTTP probe failed with statuscode: 404\\n$`));
  const ev = await out("kubectl get events --field-selector involvedObject.name=api");
  assert.deepEqual(
    ev.trim().split("\n").map((l) => l.split(/\s{2,}/).slice(1).join(" | ").replace(/node-\d$/, "NODE")),
    [
      "TYPE | REASON | OBJECT | MESSAGE",
      "Normal | Scheduled | pod/api | Successfully assigned default/api to NODE",
      'Normal | Pulled | pod/api | Container image "nginx:1.25" already present on machine',
      "Normal | Created | pod/api | Created container: api",
      "Normal | Started | pod/api | Started container api",
      "Warning | Unhealthy | pod/api | Readiness probe failed: HTTP probe failed with statuscode: 404",
    ],
  );
  // real: 2026/12/19 03:05:46 [error] 29#29: *4 open() "/usr/share/nginx/html/healthz" failed (2: No such file or directory), client: 10.42.0.1, server: localhost, request: "GET /healthz HTTP/1.1", host: "10.42.0.4:80"
  assert.match(await out("kubectl logs api"), re(`\\[error\\] \\d+#\\d+: \\*\\d+ open\\(\\) "/usr/share/nginx/html/healthz" failed \\(2: No such file or directory\\), client: ${IP}, server: localhost, request: "GET /healthz HTTP/1\\.1", host: "${IP}:80"\\n${IP} - - \\[[^\\]]+\\] "GET /healthz HTTP/1\\.1" 404 153 "-" "kube-probe/1\\.34" "-"\\n`));
  assert.equal(await out("kubectl get pod api -o jsonpath='{.status.containerStatuses[0].ready}'"), "false");
  assert.equal(await out(`kubectl get pod api -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}'`), "False");
  await wait(40);
  assert.equal(await out("kubectl get pod api"), "NAME   READY   STATUS    RESTARTS   AGE\napi    0/1     Running   0          60s\n");
  await run("kubectl expose pod api --port=80 --name=api");
  await run(CLIENT);
  await wait(12);
  // the slice still lists the address (as not ready); describe svc shows who gets traffic: nobody
  assert.match(await out("kubectl get endpointslices"), re(`\\napi-[a-z0-9]{5} +IPv4 +80 +${IP} +${AGE}\\n`));
  assert.match(await out("kubectl describe svc api"), /\nEndpoints: {16}\nSession Affinity: {9}None\n/);
  const refused = await run("kubectl exec client -- wget -qO- -T 3 http://api");
  assert.match(refused.stderr, re(`^wget: can't connect to remote host \\(${IP}\\): Connection refused\\ncommand terminated with exit code 1\\n$`));
  // readiness is about Services only: the pod's own address answers
  const ip = await out("kubectl get pod api -o jsonpath='{.status.podIP}'");
  assert.match(await out(`kubectl exec client -- wget -qO- -T 3 http://${ip}`), /^<!DOCTYPE html>\n<html>\n<head>\n<title>Welcome to nginx!<\/title>/);
  // a running pod's probe cannot be changed (a real kubectl prints a diff of the two specs after this line)
  const changed = await run("kubectl apply -f notready-fixed.yaml");
  assert.equal(changed.code, 1);
  assert.ok(changed.stderr.startsWith('The Pod "api" is invalid: spec: Forbidden: pod updates may not change fields other than `spec.containers[*].image`,`spec.initContainers[*].image`,`spec.activeDeadlineSeconds`,`spec.tolerations` (only additions to existing tolerations),`spec.terminationGracePeriodSeconds` (allow it to be set to 1 if it was previously negative)\n'), changed.stderr);
  assert.equal(await out("kubectl delete pod api"), 'pod "api" deleted from default namespace\n');
  assert.equal(await out("kubectl apply -f notready-fixed.yaml"), "pod/api created\n");
  await wait(15);
  assert.equal(await out("kubectl get pod api"), "NAME   READY   STATUS    RESTARTS   AGE\napi    1/1     Running   0          15s\n");
  assert.match(await out("kubectl describe svc api"), re(`\\nEndpoints: {16}${IP}:80\\n`));
  assert.match(await out("kubectl exec client -- wget -qO- -T 3 http://api"), /Welcome to nginx!/);
  sim.close();
});

test("an exec readiness probe follows a file: touch makes the pod ready, rm takes it out after three failures", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f execready.yaml");
  await wait(15);
  assert.equal(await out("kubectl get pod worker"), "NAME     READY   STATUS    RESTARTS   AGE\nworker   0/1     Running   0          15s\n");
  const d = await out("kubectl describe pod worker");
  assert.match(d, /\n {4}Readiness: {6}exec \[cat \/tmp\/ready\] delay=0s timeout=1s period=5s #success=1 #failure=3\n/);
  assert.match(events(d), re(`  Warning  Unhealthy  ${AGE} \\(x\\d+ over ${AGE}\\)  kubelet            Readiness probe failed: cat: can't open '/tmp/ready': No such file or directory\\n`));
  assert.deepEqual(await run("kubectl exec worker -- cat /tmp/ready"), { stdout: "", stderr: "cat: can't open '/tmp/ready': No such file or directory\ncommand terminated with exit code 1\n", code: 1 });
  assert.deepEqual(await run("kubectl exec worker -- ls /tmp"), { stdout: "", stderr: "", code: 0 });
  assert.deepEqual(await run("kubectl exec worker -- touch /tmp/ready"), { stdout: "", stderr: "", code: 0 });
  assert.deepEqual(await run("kubectl exec worker -- ls /tmp"), { stdout: "ready\n", stderr: "", code: 0 });
  await wait(8);
  assert.equal(await out("kubectl get pod worker"), "NAME     READY   STATUS    RESTARTS   AGE\nworker   1/1     Running   0          23s\n");
  await run("kubectl exec worker -- rm /tmp/ready");
  await wait(7);
  assert.match(await out("kubectl get pod worker"), /\nworker {3}1\/1 {5}Running {3}0 /, "one failure is not enough");
  await wait(14);
  assert.match(await out("kubectl get pod worker"), /\nworker {3}0\/1 {5}Running {3}0 /);
  sim.close();
});

test("a liveness probe that starts failing: the container is restarted, and the new one has the image's files again", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f live.yaml");
  await run(CLIENT);
  await wait(15);
  assert.equal(await out("kubectl get pod live"), "NAME   READY   STATUS    RESTARTS   AGE\nlive   1/1     Running   0          15s\n");
  assert.match(await out("kubectl describe pod live"), /\n {4}Liveness: {7}http-get http:\/\/:80\/ delay=0s timeout=1s period=5s #success=1 #failure=3\n/);
  const ip = await out("kubectl get pod live -o jsonpath='{.status.podIP}'");
  assert.equal(await out("kubectl exec live -- ls /usr/share/nginx/html"), "50x.html\nindex.html\n");
  assert.deepEqual(await run("kubectl exec live -- rm /usr/share/nginx/html/index.html"), { stdout: "", stderr: "", code: 0 });
  assert.deepEqual(await run(`kubectl exec client -- wget -qO- -T 3 http://${ip}`), { stdout: "", stderr: "wget: server returned error: HTTP/1.1 403 Forbidden\ncommand terminated with exit code 1\n", code: 1 });
  await wait(8);
  assert.match(await out("kubectl get pod live"), /\nlive {3}1\/1 {5}Running {3}0 /, "one or two failures: nothing yet");
  await wait(17);
  assert.match(await out("kubectl get pod live"), re(`^NAME   READY   STATUS    RESTARTS +AGE\\nlive   1/1     Running   1 \\(\\d+s ago\\)   40s\\n$`));
  const d = await out("kubectl describe pod live");
  // nginx leaves on SIGQUIT with exit code 0: "Completed", not "Error"
  assert.match(d, re(`\\n    State:          Running\\n      Started:      .+\\n    Last State:     Terminated\\n      Reason:       Completed\\n      Exit Code:    0\\n      Started:      .+\\n      Finished:     .+\\n    Ready:          True\\n    Restart Count:  1\\n`));
  const ev = events(d).split("\n").map((l) => l.trim().replace(/\s{2,}/g, " | ").replace(re(`${AGE}( \\(x\\d+ over ${AGE}\\))?`), (m) => (m.includes("(x") ? "T (xN)" : "T")).replace(/node-\d$/, "NODE"));
  assert.deepEqual(ev.slice(3, 9), [
    "Normal | Scheduled | T | default-scheduler | Successfully assigned default/live to NODE",
    'Normal | Pulled | T (xN) | kubelet | Container image "nginx:1.25" already present on machine',
    "Normal | Created | T (xN) | kubelet | Created container: live",
    "Normal | Started | T (xN) | kubelet | Started container live",
    "Warning | Unhealthy | T (xN) | kubelet | Liveness probe failed: HTTP probe failed with statuscode: 403",
    "Normal | Killing | T | kubelet | Container live failed liveness probe, will be restarted",
  ]);
  // real: [error] 30#30: *7 directory index of "/usr/share/nginx/html/" is forbidden, client: 10.42.0.1, server: localhost, request: "GET / HTTP/1.1", host: "10.42.0.8:80"
  const prev = await out("kubectl logs live --previous");
  assert.match(prev, re(`\\[error\\] \\d+#\\d+: \\*\\d+ directory index of "/usr/share/nginx/html/" is forbidden, client: ${IP}, server: localhost, request: "GET / HTTP/1\\.1", host: "${IP}:80"\\n${IP} - - \\[[^\\]]+\\] "GET / HTTP/1\\.1" 403 153 "-" "kube-probe/1\\.34" "-"\\n`));
  assert.match(prev, re(`${IP} - - \\[[^\\]]+\\] "GET / HTTP/1\\.1" 403 153 "-" "Wget" "-"\\n`));
  assert.doesNotMatch(await out("kubectl logs live"), / 403 /);
  assert.equal(await out("kubectl exec live -- ls /usr/share/nginx/html"), "50x.html\nindex.html\n");
  assert.match(await out(`kubectl exec client -- wget -qO- -T 3 http://${ip}`), /Welcome to nginx!/);
  assert.equal(await out("kubectl get pod live -o jsonpath='{.status.containerStatuses[0].restartCount}'"), "1");
  sim.close();
});

test("a liveness probe that is wrong from the start: a healthy nginx is restarted into CrashLoopBackOff", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f loop.yaml");
  await wait(12);
  // real: loop   1/1     Running   1 (5s ago)   12s
  assert.match(await out("kubectl get pod loop"), re(`\\nloop   1/1     Running   1 \\(\\ds ago\\)   12s\\n$`));
  await wait(30);
  // real: loop   0/1     CrashLoopBackOff   3 (6s ago)   43s
  assert.match(await out("kubectl get pod loop"), re(`^NAME   READY   STATUS             RESTARTS     AGE\\nloop   0/1     CrashLoopBackOff   3 \\(\\ds ago\\)   42s\\n$`));
  await wait(45);
  // real: loop   0/1     CrashLoopBackOff   4 (21s ago)   88s
  assert.match(await out("kubectl get pod loop"), re(`\\nloop   0/1     CrashLoopBackOff   4 \\(\\d+s ago\\)   87s\\n$`));
  const d = await out("kubectl describe pod loop");
  assert.match(d, /\n {4}State: {10}Waiting\n {6}Reason: {7}CrashLoopBackOff\n {4}Last State: {5}Terminated\n {6}Reason: {7}Completed\n {6}Exit Code: {4}0\n/);
  assert.match(d, /\n {4}Liveness: {7}http-get http:\/\/:80\/healthz delay=0s timeout=1s period=3s #success=1 #failure=2\n/);
  assert.match(events(d), re(`  Warning  Unhealthy  ${AGE} \\(x10 over ${AGE}\\) +kubelet            Liveness probe failed: HTTP probe failed with statuscode: 404\\n  Normal   Killing    ${AGE} \\(x5 over ${AGE}\\) +kubelet            Container loop failed liveness probe, will be restarted\\n  Warning  BackOff    ${AGE} \\(x\\d+ over ${AGE}\\) +kubelet            Back-off restarting failed container loop in pod loop_default\\([a-z0-9-]+\\)\\n$`));
  sim.close();
});

test("tcpSocket probes, and an exec liveness probe on a process that ignores SIGTERM", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f tcp.yaml");
  await run("kubectl apply -f sleeper.yaml");
  await wait(8);
  assert.equal(await out("kubectl get pod sleeper"), "NAME      READY   STATUS    RESTARTS   AGE\nsleeper   1/1     Running   0          8s\n");
  await wait(12);
  assert.equal(await out("kubectl get pod tcp"), "NAME   READY   STATUS    RESTARTS   AGE\ntcp    0/1     Running   0          20s\n");
  const d = await out("kubectl describe pod tcp");
  assert.match(d, /\n {4}Liveness: {7}tcp-socket :80 delay=5s timeout=1s period=5s #success=1 #failure=3\n {4}Readiness: {6}tcp-socket :8080 delay=0s timeout=1s period=5s #success=1 #failure=3\n/);
  assert.match(events(d), re(`  Warning  Unhealthy  ${AGE} \\(x\\d+ over ${AGE}\\)  kubelet            Readiness probe failed: dial tcp ${IP}:8080: connect: connection refused\\n$`));
  // the probe has failed twice and the kubelet has sent SIGTERM; `sleep` as process 1 does not
  // react, so the container is still the first one until the 30 s grace period runs out
  assert.equal(await out("kubectl get pod sleeper"), "NAME      READY   STATUS    RESTARTS   AGE\nsleeper   1/1     Running   0          20s\n");
  const first = await out("kubectl describe pod sleeper");
  assert.match(first, /\n {4}Liveness: {7}exec \[cat \/tmp\/healthy\] delay=10s timeout=1s period=5s #success=1 #failure=2\n/);
  assert.match(events(first), re(`  Warning  Unhealthy  ${AGE} \\(x2 over ${AGE}\\)  kubelet            Liveness probe failed: cat: can't open '/tmp/healthy': No such file or directory\\n  Normal   Killing    ${AGE} +kubelet            Container sleeper failed liveness probe, will be restarted\\n$`));
  await wait(40);
  // real: sleeper   1/1     Running   1 (15s ago)   61s
  assert.match(await out("kubectl get pod sleeper"), re(`^NAME      READY   STATUS    RESTARTS      AGE\\nsleeper   1/1     Running   1 \\(1\\ds ago\\)   60s\\n$`));
  assert.match(await out("kubectl describe pod sleeper"), /\n {4}Last State: {5}Terminated\n {6}Reason: {7}Error\n {6}Exit Code: {4}137\n/);
  assert.deepEqual(await run("kubectl logs sleeper --previous"), { stdout: "", stderr: "", code: 0 });
  sim.close();
});

test("named ports, a startup probe, every number set; and a port name nobody declared", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f named.yaml");
  await run("kubectl apply -f odd.yaml");
  await run("kubectl apply -f slow.yaml");
  await wait(12);
  assert.match(await out("kubectl get pod slow"), /\nslow {3}0\/1 {5}Running {3}0 /, "initialDelaySeconds: 20 — not asked yet");
  assert.equal(await out("kubectl get pod slow -o jsonpath='{.spec.containers[0].readinessProbe.timeoutSeconds} {.spec.containers[0].readinessProbe.failureThreshold}'"), "1 3");
  assert.equal(await out("kubectl get pod slow -o jsonpath='{.spec.containers[0].livenessProbe.periodSeconds}'"), "");
  await wait(13);
  assert.equal(await out("kubectl get pod named"), "NAME    READY   STATUS    RESTARTS   AGE\nnamed   1/1     Running   0          25s\n");
  assert.match(
    await out("kubectl describe pod named"),
    /\n {4}Port: {11}80\/TCP \(http\)\n {4}Host Port: {6}0\/TCP \(http\)\n {4}State: {10}Running\n.+\n {4}Ready: {10}True\n {4}Restart Count: {2}0\n {4}Liveness: {7}http-get http:\/\/:http\/ delay=0s timeout=1s period=10s #success=1 #failure=3\n {4}Readiness: {6}http-get http:\/\/:http\/index\.html delay=3s timeout=2s period=10s #success=2 #failure=5\n {4}Startup: {8}http-get http:\/\/:http\/ delay=0s timeout=1s period=2s #success=1 #failure=30\n/,
  );
  assert.match(await out("kubectl get pod odd"), /\nodd {4}0\/1 {5}Running {3}0 /);
  const d = await out("kubectl describe pod odd");
  assert.match(d, /\n {4}Readiness: {6}http-get http:\/\/:web\/healthz delay=0s timeout=1s period=5s #success=1 #failure=3\n/);
  assert.match(events(d), /Readiness probe errored and resulted in unknown state: strconv\.Atoi: parsing "web": invalid syntax\n/);
  await wait(5);
  assert.match(await out("kubectl get pod slow"), /\nslow {3}1\/1 {5}Running {3}0 /);
  sim.close();
});

test("what the API server refuses in a probe, and the one thing it lets through", async () => {
  const { sim, run } = await world();
  const refused = async (file, text) => assert.deepEqual(await run(`kubectl apply -f ${file}`), { stdout: "", stderr: text + "\n", code: 1 }, file);
  await refused("bad-two.yaml", 'The Pod "bad" is invalid: spec.containers[0].readinessProbe.tcpSocket: Forbidden: may not specify more than 1 handler type');
  await refused("bad-none.yaml", 'The Pod "bad" is invalid: spec.containers[0].readinessProbe: Required value: must specify a handler type');
  await refused("bad-succ.yaml", 'The Pod "bad" is invalid: spec.containers[0].livenessProbe.successThreshold: Invalid value: 2: must be 1');
  await refused("bad-period.yaml", 'The Pod "bad" is invalid: spec.containers[0].readinessProbe.periodSeconds: Invalid value: -5: must be greater than or equal to 0');
  await refused("bad-port.yaml", 'The Pod "bad" is invalid: spec.containers[0].readinessProbe.httpGet.port: Invalid value: 0: must be between 1 and 65535, inclusive');
  await refused("bad-noport.yaml", 'The Pod "bad" is invalid: spec.containers[0].readinessProbe.httpGet.port: Invalid value: 0: must be between 1 and 65535, inclusive');
  await refused("bad-nocmd.yaml", 'The Pod "bad" is invalid: spec.containers[0].readinessProbe.exec.command: Required value');
  await refused("bad-field.yaml", 'Error from server (BadRequest): error when creating "bad-field.yaml": Pod in version "v1" cannot be handled as a Pod: strict decoding error: unknown field "spec.containers[0].readinessProbe.httpget"');
  await refused("bad-lower.yaml", 'Error from server (BadRequest): error when creating "bad-lower.yaml": Pod in version "v1" cannot be handled as a Pod: strict decoding error: unknown field "spec.containers[0].livenessProbe.periodseconds"');
  await refused("bad-place.yaml", 'Error from server (BadRequest): error when creating "bad-place.yaml": Pod in version "v1" cannot be handled as a Pod: strict decoding error: unknown field "spec.readinessProbe"');
  await refused(
    "dep-bad.yaml",
    'The Deployment "shop" is invalid: \n* spec.template.spec.containers[0].livenessProbe.successThreshold: Invalid value: 3: must be 1\n* spec.template.spec.containers[0].readinessProbe.tcpSocket.port: Invalid value: 70000: must be between 1 and 65535, inclusive',
  );
  await refused("dep-field.yaml", 'Error from server (BadRequest): error when creating "dep-field.yaml": Deployment in version "v1" cannot be handled as a Deployment: strict decoding error: unknown field "spec.template.spec.containers[0].readinessProbe.initialDelay"');
  assert.match((await run("kubectl get pods")).stderr, /^No resources found in default namespace\.\n$/);
  // httpGet with no path is accepted (the simulator refused it until the second capture)
  assert.deepEqual(await run("kubectl apply -f nopath.yaml"), { stdout: "pod/nopath created\n", stderr: "", code: 0 });
  sim.close();
});

test("a rollout whose new pods never get ready waits; the old pods keep serving; undo goes back", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f shop-v1.yaml");
  assert.match(await out("kubectl rollout status deployment shop"), /deployment "shop" successfully rolled out\n$/);
  await run("kubectl expose deployment shop --port=80");
  await run(CLIENT);
  await wait(10);
  assert.equal(await out("kubectl apply -f shop-v2.yaml"), "deployment.apps/shop configured\n");
  await wait(20);
  assert.match(await out("kubectl get deploy shop"), re(`^NAME   READY   UP-TO-DATE   AVAILABLE   AGE\\nshop   2/2     1            2           ${AGE}\\n$`));
  assert.match(await out("kubectl get pods -l app=shop"), re(`^NAME +READY +STATUS +RESTARTS +AGE\\n(shop-[a-z0-9]+-[a-z0-9]{5} +1/1 +Running +0 +${AGE}\\n){2}shop-[a-z0-9]+-[a-z0-9]{5} +0/1 +Running +0 +20s\\n$`));
  assert.match(await out("kubectl get rs -l app=shop"), re(`^NAME +DESIRED +CURRENT +READY +AGE\\nshop-[a-z0-9]+ +2 +2 +2 +${AGE}\\nshop-[a-z0-9]+ +1 +1 +0 +20s\\n$`));
  assert.deepEqual(await run("kubectl rollout status deployment shop --timeout=5s"), {
    stdout: 'Waiting for deployment "shop" rollout to finish: 1 out of 2 new replicas have been updated...\n',
    stderr: "error: timed out waiting for the condition\n",
    code: 1,
  });
  const d = await out("kubectl describe deploy shop");
  assert.match(d, /\nReplicas: {15}2 desired \| 1 updated \| 3 total \| 2 available \| 1 unavailable\n/);
  assert.match(d, /\n {4}Readiness: {5}http-get http:\/\/:80\/healthz delay=0s timeout=1s period=5s #success=1 #failure=3\n/);
  assert.match(d, /\n  Available {6}True {4}MinimumReplicasAvailable\n  Progressing {4}True {4}ReplicaSetUpdated\nOldReplicaSets:  shop-[a-z0-9]+ \(2\/2 replicas created\)\nNewReplicaSet: {3}shop-[a-z0-9]+ \(1\/1 replicas created\)\n/);
  assert.match(await out("kubectl describe svc shop"), re(`\\nEndpoints: {16}${IP}:80,${IP}:80\\n`));
  assert.match(await out("kubectl exec client -- wget -qO- -T 3 http://shop"), /Welcome to nginx!/);
  assert.equal(await out("kubectl get deploy shop -o jsonpath='{.status.unavailableReplicas}'"), "1");
  assert.equal(await out("kubectl rollout undo deployment shop"), "deployment.apps/shop rolled back\n");
  await wait(10);
  assert.equal(await out("kubectl rollout status deployment shop"), 'deployment "shop" successfully rolled out\n');
  assert.match(await out("kubectl get rs -l app=shop"), re(`\\nshop-[a-z0-9]+ +2 +2 +2 +${AGE}\\nshop-[a-z0-9]+ +0 +0 +0 +${AGE}\\n$`));
  // a third version, with a deadline of 20 s
  await run("kubectl apply -f shop-v3.yaml");
  await wait(40);
  assert.deepEqual(await run("kubectl rollout status deployment shop"), { stdout: "", stderr: 'error: deployment "shop" exceeded its progress deadline\n', code: 1 });
  const late = await out("kubectl describe deploy shop");
  assert.match(late, /\n  Available {6}True {4}MinimumReplicasAvailable\n  Progressing {4}False {3}ProgressDeadlineExceeded\n/);
  // every old ReplicaSet is listed, the empty one too, oldest first
  assert.match(late, /\nOldReplicaSets:  shop-[a-z0-9]+ \(2\/2 replicas created\), shop-[a-z0-9]+ \(0\/0 replicas created\)\nNewReplicaSet: {3}shop-[a-z0-9]+ \(1\/1 replicas created\)\n/);
  await run("kubectl rollout undo deployment shop");
  await wait(10);
  assert.match(await out("kubectl describe deploy shop"), /\nOldReplicaSets:  shop-[a-z0-9]+ \(0\/0 replicas created\), shop-[a-z0-9]+ \(0\/0 replicas created\)\nNewReplicaSet: {3}shop-[a-z0-9]+ \(2\/2 replicas created\)\n/);
  sim.close();
});

test("second capture: a file makes one of two pods ready; rm, ls and wget on what is not there", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f pair.yaml");
  await run("kubectl expose deployment pair --port=80");
  await run(CLIENT);
  await run("kubectl apply -f execready.yaml");
  await wait(12);
  assert.match(await out("kubectl get deploy pair"), /\npair {3}0\/2 {5}2 {12}0 /);
  assert.match(await out("kubectl describe svc pair"), /\nEndpoints: {16}\n/);
  assert.match((await run("kubectl exec client -- wget -qO- -T 3 http://pair")).stderr, /Connection refused/);
  const p1 = await out("kubectl get pods -l app=pair -o jsonpath='{.items[0].metadata.name}'");
  const ip = await out("kubectl get pods -l app=pair -o jsonpath='{.items[0].status.podIP}'");
  assert.deepEqual(await run(`kubectl exec client -- wget -qO- -T 3 http://${ip}/ready`), { stdout: "", stderr: "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1\n", code: 1 });
  assert.deepEqual(await run(`kubectl exec ${p1} -- touch /usr/share/nginx/html/ready`), { stdout: "", stderr: "", code: 0 });
  assert.equal(await out(`kubectl exec ${p1} -- ls /usr/share/nginx/html`), "50x.html\nindex.html\nready\n");
  await wait(18);
  assert.match(await out("kubectl get pods -l app=pair"), re(`\\n${p1} +1/1 +Running +0 +${AGE}\\n`));
  assert.match(await out("kubectl get deploy pair"), /\npair {3}1\/2 {5}2 {12}1 /);
  assert.match(await out("kubectl describe svc pair"), re(`\\nEndpoints: {16}${esc(ip)}:80\\n`));
  // an empty file: 200 with nothing in it
  assert.deepEqual(await run("kubectl exec client -- wget -qO- -T 3 http://pair/ready"), { stdout: "", stderr: "", code: 0 });
  assert.match((await run("kubectl exec client -- wget -T 3 -O /dev/null http://pair/ready")).stderr, re(`^Connecting to pair \\(${IP}:80\\)\\nsaving to '/dev/null'\\n'/dev/null' saved\\n$`));
  assert.match(await out(`kubectl logs ${p1}`), re(`${IP} - - \\[[^\\]]+\\] "GET /ready HTTP/1\\.1" 200 0 "-" "Wget" "-"\\n`));
  assert.deepEqual(await run(`kubectl exec ${p1} -- rm /usr/share/nginx/html/nope.html`), { stdout: "", stderr: "rm: cannot remove '/usr/share/nginx/html/nope.html': No such file or directory\ncommand terminated with exit code 1\n", code: 1 });
  assert.deepEqual(await run(`kubectl exec ${p1} -- ls /nope`), { stdout: "", stderr: "ls: cannot access '/nope': No such file or directory\ncommand terminated with exit code 2\n", code: 2 });
  assert.equal(await out(`kubectl exec ${p1} -- ls /usr/share/nginx`), "html\n");
  assert.deepEqual(await run("kubectl exec worker -- ls /nope"), { stdout: "", stderr: "ls: /nope: No such file or directory\ncommand terminated with exit code 1\n", code: 1 });
  assert.deepEqual(await run("kubectl exec worker -- rm /tmp/nope"), { stdout: "", stderr: "rm: can't remove '/tmp/nope': No such file or directory\ncommand terminated with exit code 1\n", code: 1 });
  assert.deepEqual(await run("kubectl exec worker -- test -f /tmp/nope"), { stdout: "", stderr: "command terminated with exit code 1\n", code: 1 });
  sim.close();
});

test("second capture: --field-selector, and a filter in -o jsonpath", async () => {
  const { sim, run, out, wait } = await world();
  await run("kubectl apply -f pair.yaml");
  await run("kubectl apply -f execready.yaml");
  await wait(20);
  assert.match(await out("kubectl get pods --field-selector status.phase=Running"), re(`^NAME +READY +STATUS +RESTARTS +AGE\\n(pair-\\S+ +0/1 +Running +0 +20s\\n){2}worker +0/1 +Running +0 +20s\\n$`));
  assert.deepEqual(await run("kubectl get pods --field-selector status.phase=Pending"), { stdout: "", stderr: "No resources found in default namespace.\n", code: 0 });
  assert.match(await out("kubectl get pods --field-selector metadata.name=worker"), /^NAME {5}READY {3}STATUS {4}RESTARTS {3}AGE\nworker {3}0\/1 /);
  assert.deepEqual(await run("kubectl get pods --field-selector status.phase!=Running"), { stdout: "", stderr: "No resources found in default namespace.\n", code: 0 });
  const warn = (await out("kubectl get events --field-selector type=Warning")).trim().split("\n");
  assert.equal(warn.length, 4);
  assert.match(warn[1], /Warning +Unhealthy +pod\/pair-\S+ +Readiness probe failed: HTTP probe failed with statuscode: 404$/);
  assert.match(warn[3], /Warning +Unhealthy +pod\/worker +Readiness probe failed: cat: can't open '\/tmp\/ready': No such file or directory$/);
  assert.ok(warn[1].split(/\s+/)[3] < warn[2].split(/\s+/)[3], "grouped by object name, as the API server returns them");
  assert.equal((await out("kubectl get events --field-selector reason=Unhealthy,involvedObject.name=worker")).trim().split("\n").length, 2);
  assert.match(await out("kubectl get events --field-selector involvedObject.kind=Deployment"), /^LAST SEEN +TYPE +REASON +OBJECT +MESSAGE\n\S+ +Normal +ScalingReplicaSet +deployment\/pair +Scaled up replica set pair-[a-z0-9]+ from 0 to 2\n$/);
  assert.deepEqual(await run("kubectl get pods --field-selector foo=bar"), { stdout: "", stderr: 'Error from server (BadRequest): Unable to find "/v1, Resource=pods" that match label selector "", field selector "foo=bar": field label not supported: foo\n', code: 1 });
  assert.deepEqual(await run("kubectl get events --field-selector foo=bar"), { stdout: "", stderr: 'Error from server (BadRequest): Unable to find "/v1, Resource=events" that match label selector "", field selector "foo=bar": field label not supported: foo\n', code: 1 });
  assert.deepEqual(await run("kubectl get pods --field-selector status.phase"), {
    stdout: "",
    stderr: `Error from server (BadRequest): Unable to find "/v1, Resource=pods" that match label selector "", field selector "status.phase": invalid selector: 'status.phase'; can't understand 'status.phase'\n`,
    code: 1,
  });
  assert.equal(await out("kubectl get pod worker -o jsonpath='{.status.containerStatuses[0].restartCount}'"), "0");
  assert.equal(await out(`kubectl get pod worker -o jsonpath='{.status.containerStatuses[?(@.name=="worker")].ready}'`), "false");
  assert.equal(await out(`kubectl get pod worker -o jsonpath='{.status.conditions[?(@.type=="Nope")].status}'`), "");
  // real, once the pod is ready: PodReadyToStartContainers Initialized Ready ContainersReady PodScheduled
  assert.equal(await out(`kubectl get pod worker -o jsonpath='{.status.conditions[?(@.status=="True")].type}'`), "PodReadyToStartContainers Initialized PodScheduled");
  await run("kubectl exec worker -- touch /tmp/ready");
  await wait(8);
  assert.equal(await out(`kubectl get pod worker -o jsonpath='{.status.conditions[?(@.status=="True")].type}'`), "PodReadyToStartContainers Initialized Ready ContainersReady PodScheduled");
  sim.close();
});
