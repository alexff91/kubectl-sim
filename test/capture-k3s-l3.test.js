// Level 3 "Services" of the Kubernetes course, checked against what a real cluster printed:
// kubectl on k3s v1.34.1 (rancher/k3s:v1.34.1-k3s1), captured on 17 Dec 2026. Addresses, node
// ports, pod-template hashes, name suffixes and ages differ between a real cluster and the
// simulator, so those parts are matched loosely; everything else is the real text.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";

const API = `apiVersion: v1
kind: Service
metadata:
  name: api
spec:
  selector:
    app: web
  ports:
  - port: 80
    targetPort: 80
`;
const SHOP = `apiVersion: v1
kind: Service
metadata:
  name: shop
spec:
  type: NodePort
  selector:
    app: web
  ports:
  - port: 80
    targetPort: 80
    nodePort: 30080
`;
const PAGE = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
<style>
html { color-scheme: light dark; }
body { width: 35em; margin: 0 auto;
font-family: Tahoma, Verdana, Arial, sans-serif; }
</style>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and
working. Further configuration is required.</p>

<p>For online documentation and support please refer to
<a href="http://nginx.org/">nginx.org</a>.<br/>
Commercial support is available at
<a href="http://nginx.com/">nginx.com</a>.</p>

<p><em>Thank you for using nginx.</em></p>
</body>
</html>
`;

let sim;
before(async () => {
  sim = await createSimulation({
    files: {
      "api-svc.yaml": API,
      "typo.yaml": API.replace("app: web", "app: wbe").replace("name: api", "name: typo"),
      "noports.yaml": API.split("  ports:")[0].replace("name: api", "name: noports"),
      "appsv1.yaml": API.replace("apiVersion: v1", "apiVersion: apps/v1").replace("name: api", "name: wrongver"),
      "badfield.yaml": API.replace("  selector:", "  selektor:").replace("name: api", "name: badfield"),
      "np.yaml": SHOP,
      "np-bad.yaml": SHOP.replace("nodePort: 30080", "nodePort: 8080").replace("name: shop", "name: shop2"),
      "np-dup.yaml": SHOP.replace("name: shop", "name: shop3"),
      "np-cip.yaml": SHOP.replace("  type: NodePort", "  type: ClusterIP").replace("name: shop", "name: shop4"),
      "np-case.yaml": SHOP.replace("  type: NodePort", "  type: nodeport").replace("name: shop", "name: shop5").replace("30080", "30081"),
    },
  });
});
after(() => sim.close());
const run = (line) => sim.run(line);
const IP = "\\d+\\.\\d+\\.\\d+\\.\\d+";
const AGE = "\\d+[smh](\\d+[sm])?";
const S = "[a-z0-9]{5}";
const re = (s) => new RegExp(s);

test("every cluster starts with the kubernetes Service", async () => {
  assert.match((await run("kubectl get svc")).stdout, re(`^NAME +TYPE +CLUSTER-IP +EXTERNAL-IP +PORT\\(S\\) +AGE\\nkubernetes +ClusterIP +${IP} +<none> +443/TCP +${AGE}\\n$`));
  assert.match((await run("kubectl get svc kubernetes -o wide")).stdout, re(`\\nkubernetes +ClusterIP +${IP} +<none> +443/TCP +${AGE} +<none>\\n$`));
  assert.match((await run("kubectl get svc --show-labels")).stdout, /component=apiserver,provider=kubernetes\n$/);
  assert.match(
    (await run("kubectl describe svc kubernetes")).stdout,
    re(`^Name: +kubernetes\\nNamespace: +default\\nLabels: +component=apiserver\\n +provider=kubernetes\\nAnnotations: +<none>\\nSelector: +<none>\\nType: +ClusterIP\\nIP Family Policy: +SingleStack\\nIP Families: +IPv4\\nIP: +${IP}\\nIPs: +${IP}\\nPort: +https  443/TCP\\nTargetPort: +6443/TCP\\nEndpoints: +${IP}:6443\\nSession Affinity: +None\\nInternal Traffic Policy: +Cluster\\nEvents: +<none>\\n$`),
  );
});

test("expose: no port, exposed, AlreadyExists", async () => {
  await run("kubectl create deployment web --image=nginx:1.25 --replicas=2");
  await sim.advance(40_000);
  assert.deepEqual(await run("kubectl expose deployment web"), { stdout: "", stderr: "error: couldn't find port via --port flag or introspection\n", code: 1 });
  assert.equal((await run("kubectl expose deployment web --port=80")).stdout, "service/web exposed\n");
  assert.equal((await run("kubectl expose deployment web --port=80")).stderr, 'Error from server (AlreadyExists): services "web" already exists\n');
  assert.match((await run("kubectl get svc")).stdout, re(`\\nkubernetes +ClusterIP +${IP} +<none> +443/TCP +${AGE}\\nweb +ClusterIP +${IP} +<none> +80/TCP +0s\\n$`));
  assert.match((await run("kubectl get svc web -o wide")).stdout, re(`^NAME +TYPE +CLUSTER-IP +EXTERNAL-IP +PORT\\(S\\) +AGE +SELECTOR\\nweb +ClusterIP +${IP} +<none> +80/TCP +0s +app=web\\n$`));
});

test("describe svc, -o yaml", async () => {
  const d = (await run("kubectl describe svc web")).stdout;
  assert.match(
    d,
    re(
      `^Name: {21}web\\nNamespace: {16}default\\nLabels: {19}app=web\\nAnnotations: {14}<none>\\nSelector: {17}app=web\\nType: {21}ClusterIP\\nIP Family Policy: {9}SingleStack\\nIP Families: {14}IPv4\\nIP: {23}${IP}\\nIPs: {22}${IP}\\nPort: {21}<unset>  80/TCP\\nTargetPort: {15}80/TCP\\nEndpoints: {16}${IP}:80,${IP}:80\\nSession Affinity: {9}None\\nInternal Traffic Policy: {2}Cluster\\nEvents: {19}<none>\\n$`,
    ),
  );
  const y = (await run("kubectl get svc web -o yaml")).stdout;
  assert.match(y, /\n  internalTrafficPolicy: Cluster\n  ipFamilies:\n  - IPv4\n  ipFamilyPolicy: SingleStack\n  ports:\n  - port: 80\n    protocol: TCP\n    targetPort: 80\n  selector:\n    app: web\n  sessionAffinity: None\n  type: ClusterIP\nstatus:\n  loadBalancer: \{\}\n$/);
});

test("endpoints (deprecated) and endpointslices", async () => {
  const ep = await run("kubectl get endpoints web");
  assert.equal(ep.stderr, "Warning: v1 Endpoints is deprecated in v1.33+; use discovery.k8s.io/v1 EndpointSlice\n");
  assert.match(ep.stdout, re(`^NAME +ENDPOINTS +AGE\\nweb +${IP}:80,${IP}:80 +${AGE}\\n$`));
  assert.match((await run("kubectl get ep")).stdout, re(`\\nkubernetes +${IP}:6443 +${AGE}\\nweb +`));
  const es = (await run("kubectl get endpointslices")).stdout;
  assert.match(es, re(`^NAME +ADDRESSTYPE +PORTS +ENDPOINTS +AGE\\nkubernetes +IPv4 +6443 +${IP} +${AGE}\\nweb-${S} +IPv4 +80 +${IP},${IP} +${AGE}\\n$`));
  assert.match((await run("kubectl get endpointslices -l kubernetes.io/service-name=web")).stdout, re(`^NAME +ADDRESSTYPE +PORTS +ENDPOINTS +AGE\\nweb-${S} +IPv4 +80 +${IP},${IP} +${AGE}\\n$`));
  const name = (await run("kubectl get endpointslices -l kubernetes.io/service-name=web -o name")).stdout.trim();
  assert.match(name, re(`^endpointslice\\.discovery\\.k8s\\.io/web-${S}$`));
  const d = (await run(`kubectl describe ${name}`)).stdout;
  assert.match(d, re(`^Name: +web-${S}\\nNamespace: +default\\nLabels: +app=web\\n +endpointslice\\.kubernetes\\.io/managed-by=endpointslice-controller\\.k8s\\.io\\n +kubernetes\\.io/service-name=web\\n`));
  assert.match(d, re(`\\nAddressType: +IPv4\\nPorts:\\n  Name +Port +Protocol\\n  ---- +---- +--------\\n  <unset> +80 +TCP\\nEndpoints:\\n  - Addresses: +${IP}\\n    Conditions:\\n      Ready: +true\\n    Hostname: +<unset>\\n    TargetRef: +Pod/web-[a-z0-9]+-${S}\\n    NodeName: +\\S+\\n    Zone: +<unset>\\n`));
  assert.match(d, /\nEvents: +<none>\n$/);
});

test("wget from another pod: by name, by address, and the three ways it fails", async () => {
  await run("kubectl run client --image=busybox:1.36 --command -- sleep 3600");
  await sim.advance(25_000);
  for (const url of ["http://web", "http://web.default", "http://web.default.svc.cluster.local", "http://web:80"]) {
    assert.deepEqual(await run(`kubectl exec client -- wget -qO- ${url}`), { stdout: PAGE, stderr: "", code: 0 }, url);
  }
  assert.equal(PAGE.length, 615);
  const ip = /clusterIP: (\S+)/.exec((await run("kubectl get svc web -o yaml")).stdout)[1];
  assert.equal((await run(`kubectl exec client -- wget -qO- http://${ip}`)).stdout, PAGE);
  assert.deepEqual(await run("kubectl exec client -- wget -qO- -T 3 http://nope"), { stdout: "", stderr: "wget: bad address 'nope'\ncommand terminated with exit code 1\n", code: 1 });
  assert.deepEqual(await run("kubectl exec client -- wget -qO- -T 3 http://web:8080"), { stdout: "", stderr: "wget: download timed out\ncommand terminated with exit code 1\n", code: 1 });
  assert.equal((await run("kubectl exec client -- wget -O- http://web")).stderr, `Connecting to web (${ip}:80)\nwriting to stdout\n-                    100% |********************************|   615  0:00:00 ETA\nwritten to stdout\n`);
  assert.equal((await run("kubectl exec client -- wget http://web")).stderr, `Connecting to web (${ip}:80)\nsaving to 'index.html'\nindex.html           100% |********************************|   615  0:00:00 ETA\n'index.html' saved\n`);
  assert.equal((await run("kubectl exec client wget -qO- http://web")).stderr, "error: unknown shorthand flag: 'O' in -O-\nSee 'kubectl exec --help' for usage.\n");
  // second capture, 17 Dec 2026: no scheme, a 404, a file that is there already, no timeout given
  assert.equal((await run("kubectl exec client -- wget -qO- web")).stdout, PAGE);
  assert.equal((await run("kubectl exec client -- wget -qO- http://web.default.svc")).stdout, PAGE);
  assert.equal((await run("kubectl exec client -- wget -qO- -T 3 http://web.other")).stderr, "wget: bad address 'web.other'\ncommand terminated with exit code 1\n");
  assert.equal((await run("kubectl exec client -- wget -qO- http://web/nope")).stderr, "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1\n");
  assert.equal((await run("kubectl exec client -- wget -q http://web")).stderr, "wget: can't open 'index.html': File exists\ncommand terminated with exit code 1\n");
  assert.equal((await run("kubectl exec client -- wget -qO- http://web:8080")).stderr, `wget: can't connect to remote host (${ip}): Connection timed out\ncommand terminated with exit code 1\n`);
  assert.equal((await run("kubectl exec client -- hostname")).stdout, "client\n");
  assert.match((await run("kubectl exec client -- wget")).stderr, /^BusyBox v1\.36\.1 \(2023-05-18 22:34:17 UTC\) multi-call binary\.\n\nUsage: wget \[-cqS\]/);
  assert.match((await run("kubectl exec client -- wget -qO- -X http://web")).stderr, /^wget: invalid option -- 'X'\nBusyBox v1\.36\.1/);
  // nginx logs the caller's address and wget's user agent
  const pods = (await run("kubectl get pods -l app=web -o name")).stdout.trim().split("\n");
  let lines = "";
  for (const p of pods) lines += (await run(`kubectl logs ${p}`)).stdout;
  assert.match(lines, re(`\\n${IP} - - \\[\\d\\d/\\w{3}/\\d{4}:\\d\\d:\\d\\d:\\d\\d \\+0000\\] "GET / HTTP/1\\.1" 200 615 "-" "Wget" "-"\\n`));
  assert.match(lines, re(`\\n\\d{4}/\\d\\d/\\d\\d \\d\\d:\\d\\d:\\d\\d \\[error\\] 30#30: \\*\\d+ open\\(\\) "/usr/share/nginx/html/nope" failed \\(2: No such file or directory\\), client: ${IP}, server: localhost, request: "GET /nope HTTP/1\\.1", host: "web"\\n${IP} - - \\[[^\\]]+\\] "GET /nope HTTP/1\\.1" 404 153 "-" "Wget" "-"\\n`));
  const clientIp = /\n\S+ +1\/1 +Running +0 +\S+ +(\S+) /.exec((await run("kubectl get pod client -o wide")).stdout)[1];
  assert.ok(lines.includes(`\n${clientIp} - - [`), "the access log names the client pod's address");
});

test("endpoints follow the pods; no pods, no endpoints, connection refused", async () => {
  await run("kubectl scale deployment web --replicas=3");
  await sim.advance(30_000);
  assert.match((await run("kubectl get endpointslices")).stdout, re(`\\nweb-${S} +IPv4 +80 +${IP},${IP},${IP} +${AGE}\\n$`));
  assert.match((await run("kubectl describe svc web")).stdout, re(`\\nEndpoints: +${IP}:80,${IP}:80,${IP}:80\\n`));
  await run("kubectl scale deployment web --replicas=0");
  await sim.advance(40_000);
  assert.match((await run("kubectl get endpointslices")).stdout, re(`\\nweb-${S} +IPv4 +<unset> +<unset> +${AGE}\\n$`));
  assert.match((await run("kubectl get endpoints web")).stdout, re(`^NAME +ENDPOINTS +AGE\\nweb +<none> +${AGE}\\n$`));
  assert.match((await run("kubectl describe svc web")).stdout, /\nEndpoints: {16}\nSession Affinity/);
  const ip = /clusterIP: (\S+)/.exec((await run("kubectl get svc web -o yaml")).stdout)[1];
  assert.deepEqual(await run("kubectl exec client -- wget -qO- -T 3 http://web"), { stdout: "", stderr: `wget: can't connect to remote host (${ip}): Connection refused\ncommand terminated with exit code 1\n`, code: 1 });
  await run("kubectl scale deployment web --replicas=2");
  await sim.advance(30_000);
  assert.equal((await run("kubectl exec client -- wget -qO- -T 3 http://web")).stdout, PAGE);
});

test("port and targetPort", async () => {
  assert.equal((await run("kubectl expose deployment web --port=8080 --target-port=80 --name=web8080")).stdout, "service/web8080 exposed\n");
  assert.match((await run("kubectl get svc web8080")).stdout, re(`\\nweb8080 +ClusterIP +${IP} +<none> +8080/TCP +0s\\n$`));
  assert.match((await run("kubectl describe svc web8080")).stdout, re(`\\nPort: +<unset>  8080/TCP\\nTargetPort: +80/TCP\\nEndpoints: +${IP}:80,${IP}:80\\n`));
  assert.equal((await run("kubectl exec client -- wget -qO- -T 3 http://web8080:8080")).stdout, PAGE);
  assert.equal((await run("kubectl exec client -- wget -qO- -T 3 http://web8080")).stderr, "wget: download timed out\ncommand terminated with exit code 1\n");
  await run("kubectl expose deployment web --port=80 --target-port=8080 --name=wrongport");
  assert.match((await run("kubectl describe svc wrongport")).stdout, re(`\\nPort: +<unset>  80/TCP\\nTargetPort: +8080/TCP\\nEndpoints: +${IP}:8080,${IP}:8080\\n`));
  assert.match((await run("kubectl get endpointslices")).stdout, re(`\\nwrongport-${S} +IPv4 +8080 +${IP},${IP} +${AGE}\\n`));
  assert.match((await run("kubectl exec client -- wget -qO- -T 3 http://wrongport")).stderr, re(`^wget: can't connect to remote host \\(${IP}\\): Connection refused\\ncommand terminated with exit code 1\\n$`));
});

test("a Service from YAML: dry run, created, unchanged, configured; a selector that matches nothing", async () => {
  const y = (await run("kubectl expose deployment web --port=80 --name=web2 --dry-run=client -o yaml")).stdout;
  assert.equal(y, "apiVersion: v1\nkind: Service\nmetadata:\n  labels:\n    app: web\n  name: web2\nspec:\n  ports:\n  - port: 80\n    protocol: TCP\n    targetPort: 80\n  selector:\n    app: web\nstatus:\n  loadBalancer: {}\n");
  sim.fs.writeFile("svc.yaml", y);
  assert.equal((await run("kubectl apply -f svc.yaml")).stdout, "service/web2 created\n");
  assert.equal((await run("kubectl apply -f svc.yaml")).stdout, "service/web2 unchanged\n");
  sim.fs.writeFile("svc.yaml", y.replace("port: 80", "port: 8000"));
  assert.equal((await run("kubectl apply -f svc.yaml")).stdout, "service/web2 configured\n");
  assert.match((await run("kubectl get svc web2")).stdout, re(`\\nweb2 +ClusterIP +${IP} +<none> +8000/TCP +${AGE}\\n$`));
  assert.equal((await run("kubectl apply -f api-svc.yaml")).stdout, "service/api created\n");
  assert.match((await run("kubectl describe svc api")).stdout, re(`\\nLabels: +<none>\\nAnnotations: +<none>\\nSelector: +app=web\\n`));
  assert.equal((await run("kubectl apply -f typo.yaml")).stdout, "service/typo created\n");
  assert.match((await run("kubectl get svc typo -o wide")).stdout, re(`\\ntypo +ClusterIP +${IP} +<none> +80/TCP +0s +app=wbe\\n$`));
  assert.match((await run("kubectl describe svc typo")).stdout, /\nSelector: +app=wbe\n[\s\S]*\nEndpoints: {16}\nSession Affinity/);
  assert.match((await run("kubectl get endpointslices")).stdout, re(`\\ntypo-${S} +IPv4 +<unset> +<unset> +${AGE}\\n`));
  assert.match((await run("kubectl exec client -- wget -qO- -T 3 http://typo")).stderr, re(`^wget: can't connect to remote host \\(${IP}\\): Connection refused\\n`));
  assert.equal((await run("kubectl get pods -l app=wbe")).stderr, "No resources found in default namespace.\n");
});

test("what the API server refuses", async () => {
  assert.equal((await run("kubectl apply -f noports.yaml")).stderr, 'The Service "noports" is invalid: spec.ports: Required value\n');
  assert.equal((await run("kubectl apply -f appsv1.yaml")).stderr, 'error: resource mapping not found for name: "wrongver" namespace: "" from "appsv1.yaml": no matches for kind "Service" in version "apps/v1"\nensure CRDs are installed first\n');
  assert.equal((await run("kubectl apply -f badfield.yaml")).stderr, 'Error from server (BadRequest): error when creating "badfield.yaml": Service in version "v1" cannot be handled as a Service: strict decoding error: unknown field "spec.selektor"\n');
  assert.equal((await run("kubectl expose deployment web --type=Foo --port=80 --name=x")).stderr, 'The Service "x" is invalid: spec.type: Unsupported value: "Foo": supported values: "ClusterIP", "ExternalName", "LoadBalancer", "NodePort"\n');
  assert.equal(
    (await run("kubectl expose deployment web --port=80 --name=Web_1")).stderr,
    `The Service "Web_1" is invalid: metadata.name: Invalid value: "Web_1": a DNS-1035 label must consist of lower case alphanumeric characters or '-', start with an alphabetic character, and end with an alphanumeric character (e.g. 'my-name',  or 'abc-123', regex used for validation is '[a-z]([-a-z0-9]*[a-z0-9])?')\n`,
  );
  assert.equal((await run("kubectl expose deployment web --port=http --name=strport")).stderr, 'error: strconv.Atoi: parsing "http": invalid syntax\n');
  assert.equal((await run("kubectl expose deployment web --port=0 --name=zero")).stderr, 'The Service "zero" is invalid: \n* spec.ports[0].port: Invalid value: 0: must be between 1 and 65535, inclusive\n* spec.ports[0].targetPort: Invalid value: 0: must be between 1 and 65535, inclusive\n');
  assert.equal((await run("kubectl expose deployment web --port=70000 --name=big")).stderr, 'The Service "big" is invalid: \n* spec.ports[0].port: Invalid value: 70000: must be between 1 and 65535, inclusive\n* spec.ports[0].targetPort: Invalid value: 70000: must be between 1 and 65535, inclusive\n');
  assert.equal((await run("kubectl expose rs --port=80")).stderr, "error: resource(s) were provided, but no name was specified\n");
  assert.equal((await run("kubectl expose deployment nope --port=80")).stderr, 'Error from server (NotFound): deployments.apps "nope" not found\n');
  for (const c of ["get", "describe", "delete"]) assert.equal((await run(`kubectl ${c} svc nope`)).stderr, 'Error from server (NotFound): services "nope" not found\n');
});

test("NodePort and LoadBalancer", async () => {
  assert.equal((await run("kubectl expose deployment web --type=NodePort --port=80 --name=web-np")).stdout, "service/web-np exposed\n");
  const g = (await run("kubectl get svc web-np")).stdout;
  assert.match(g, re(`^NAME +TYPE +CLUSTER-IP +EXTERNAL-IP +PORT\\(S\\) +AGE\\nweb-np +NodePort +${IP} +<none> +80:3\\d{4}/TCP +0s\\n$`));
  assert.match((await run("kubectl describe svc web-np")).stdout, re(`\\nType: +NodePort\\n[\\s\\S]*\\nPort: +<unset>  80/TCP\\nTargetPort: +80/TCP\\nNodePort: +<unset>  3\\d{4}/TCP\\nEndpoints: +${IP}:80,${IP}:80\\nSession Affinity: +None\\nExternal Traffic Policy: +Cluster\\nInternal Traffic Policy: +Cluster\\nEvents: +<none>\\n$`));
  assert.match((await run("kubectl get svc web-np -o yaml")).stdout, /\n  externalTrafficPolicy: Cluster\n  internalTrafficPolicy: Cluster\n[\s\S]*\n  - nodePort: 3\d{4}\n    port: 80\n/);
  const nodePort = /80:(\d+)\/TCP/.exec(g)[1];
  const nodeIp = re(IP).exec((await run("kubectl get nodes -o wide")).stdout.split("\n")[1])[0];
  assert.equal((await run(`kubectl exec client -- wget -qO- -T 3 http://${nodeIp}:${nodePort}`)).stdout, PAGE);
  assert.equal((await run("kubectl apply -f np.yaml")).stdout, "service/shop created\n");
  assert.match((await run("kubectl get svc shop -o wide")).stdout, re(`\\nshop +NodePort +${IP} +<none> +80:30080/TCP +0s +app=web\\n$`));
  assert.equal((await run(`kubectl exec client -- wget -qO- -T 3 http://${nodeIp}:30080`)).stdout, PAGE);
  assert.equal((await run("kubectl exec client -- wget -qO- -T 3 http://shop")).stdout, PAGE);
  // the node port is a port of the nodes, not of the Service's own address
  assert.equal((await run("kubectl exec client -- wget -qO- -T 3 http://shop:30080")).stderr, "wget: download timed out\ncommand terminated with exit code 1\n");
  assert.equal((await run("kubectl apply -f np-bad.yaml")).stderr, 'The Service "shop2" is invalid: spec.ports[0].nodePort: Invalid value: 8080: provided port is not in the valid range. The range of valid ports is 30000-32767\n');
  assert.equal((await run("kubectl apply -f np-dup.yaml")).stderr, 'The Service "shop3" is invalid: spec.ports[0].nodePort: Invalid value: 30080: provided port is already allocated\n');
  assert.equal((await run("kubectl apply -f np-cip.yaml")).stderr, "The Service \"shop4\" is invalid: spec.ports[0].nodePort: Forbidden: may not be used when `type` is 'ClusterIP'\n");
  assert.equal((await run("kubectl apply -f np-case.yaml")).stderr, 'The Service "shop5" is invalid: spec.type: Unsupported value: "nodeport": supported values: "ClusterIP", "ExternalName", "LoadBalancer", "NodePort"\n');
  await run("kubectl expose deployment web --type=LoadBalancer --port=80 --name=web-lb");
  assert.match((await run("kubectl get svc web-lb")).stdout, re(`\\nweb-lb +LoadBalancer +${IP} +<pending> +80:3\\d{4}/TCP +0s\\n$`));
});

test("expose a pod; a deployment whose pods are not ready has no endpoints", async () => {
  await run("kubectl run solo --image=nginx:1.25");
  await sim.advance(15_000);
  assert.equal((await run("kubectl expose pod solo --port=80")).stdout, "service/solo exposed\n");
  assert.match((await run("kubectl get svc solo -o wide")).stdout, re(`\\nsolo +ClusterIP +${IP} +<none> +80/TCP +0s +run=solo\\n$`));
  assert.match((await run("kubectl describe svc solo")).stdout, re(`\\nLabels: +run=solo\\n[\\s\\S]*\\nEndpoints: +${IP}:80\\n`));
  await run("kubectl create deployment bad --image=nginx:1.2.3");
  assert.equal((await run("kubectl expose deployment bad --port=80")).stdout, "service/bad exposed\n");
  await sim.advance(25_000);
  assert.match((await run("kubectl describe svc bad")).stdout, /\nEndpoints: {16}\nSession Affinity/);
  // the slice lists the pod's address all the same, marked not ready
  assert.match((await run("kubectl get endpointslices -l kubernetes.io/service-name=bad")).stdout, re(`\\nbad-${S} +IPv4 +80 +${IP} +${AGE}\\n$`));
  assert.match((await run("kubectl get endpointslices -l kubernetes.io/service-name=bad -o yaml")).stdout, /\n    conditions:\n      ready: false\n      serving: false\n      terminating: false\n/);
  assert.match((await run("kubectl exec client -- wget -qO- -T 3 http://bad")).stderr, re(`^wget: can't connect to remote host \\(${IP}\\): Connection refused\\n`));
});

test("delete: the Service goes, the name stops resolving; the deployment goes, the Service stays", async () => {
  assert.equal((await run("kubectl delete svc web8080 wrongport")).stdout, 'service "web8080" deleted from default namespace\nservice "wrongport" deleted from default namespace\n');
  assert.equal((await run("kubectl delete service web")).stdout, 'service "web" deleted from default namespace\n');
  assert.equal((await run("kubectl exec client -- wget -qO- -T 3 http://web")).stderr, "wget: bad address 'web'\ncommand terminated with exit code 1\n");
  await run("kubectl expose deployment web --port=80");
  assert.equal((await run("kubectl delete deployment web")).stdout, 'deployment.apps "web" deleted from default namespace\n');
  await sim.advance(40_000);
  assert.match((await run("kubectl get svc web")).stdout, re(`\\nweb +ClusterIP +${IP} +<none> +80/TCP +${AGE}\\n$`));
  assert.match((await run("kubectl get endpointslices")).stdout, re(`\\nweb-${S} +IPv4 +<unset> +<unset> +${AGE}\\n`));
  assert.match((await run("kubectl describe svc api")).stdout, /\nEndpoints: {16}\nSession Affinity/);
  assert.equal((await run("kubectl delete -f api-svc.yaml")).stdout, 'service "api" deleted from default namespace\n');
  assert.equal((await run("kubectl delete -f api-svc.yaml")).stderr, 'Error from server (NotFound): error when deleting "api-svc.yaml": services "api" not found\n');
});
