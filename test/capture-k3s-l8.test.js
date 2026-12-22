// Level 8 "Ingress" of the Kubernetes course, checked against what a real cluster printed:
// kubectl on k3s v1.34.1 (rancher/k3s:v1.34.1-k3s1) with the ingress controller k3s ships,
// traefik 3.5.1, three scripted runs on 22 Dec 2026: 269 commands, 150 for the lessons as they
// are taught, and 105 for which rule wins when two match. The real answers are in
// capture-k3s-l8.real.js, verbatim; here each command is typed again and its answer compared.
// Addresses, ages, uids and resource versions differ between any two clusters and are matched
// loosely; a table's column widths follow them, so a table is compared word by word and a
// `describe` (whose addresses end the line) character by character.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";
import { REAL, REAL_B, REAL_C } from "./capture-k3s-l8.real.js";

const deploy = (name, replicas) => `apiVersion: apps/v1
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
        image: nginx:1.27
`;
const path = (p, type, svc, port = "number: 80") => `      - path: ${p}
        pathType: ${type}
        backend:
          service:
            name: ${svc}
            port:
              ${port}
`;
const ingress = (name, spec) => `apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: ${name}\nspec:\n${spec}`;
const rule = (host, ...paths) => `  - host: ${host}\n    http:\n      paths:\n${paths.join("")}`;
const one = (name, host, svc, port) => ingress(name, "  rules:\n" + rule(host, path("/", "Prefix", svc, port)));
// the capture's files, as its script wrote them
const FILES = {
  "/tmp/shop.yaml": deploy("shop", 2),
  "/tmp/api.yaml": deploy("api", 1),
  "/tmp/ing.yaml": one("shop", "shop.example", "shop"),
  "/tmp/paths.yaml": ingress("shop", "  rules:\n" + rule("shop.example", path("/", "Prefix", "shop"), path("/api", "Prefix", "api"), path("/status", "Exact", "api"))),
  "/tmp/c1.yaml": one("ghost", "ghost.example", "nope"),
  "/tmp/c2.yaml": one("empty", "empty.example", "empty"),
  "/tmp/c3.yaml": one("port", "port.example", "shop", "number: 8080"),
  "/tmp/c4.yaml": one("named", "named.example", "shop", "name: http"),
  "/tmp/c5.yaml": ingress("other", "  ingressClassName: nginx\n  rules:\n" + rule("other.example", path("/", "Prefix", "shop"))),
  "/tmp/c6.yaml": one("noclass", "noclass.example", "shop"),
  // the Service `kubectl create service clusterip empty --tcp=80:80` makes: it selects app=empty, and no pod has that label
  "/tmp/empty-svc.yaml": "apiVersion: v1\nkind: Service\nmetadata:\n  name: empty\nspec:\n  selector:\n    app: empty\n  ports:\n  - port: 80\n",
  "/tmp/d1.yaml": ingress("hosts", "  rules:\n" + ["a.example shop", "b.example api", "c.example api", "d.example api"].map((x) => rule(x.split(" ")[0], path("/", "Prefix", x.split(" ")[1]))).join("")),
  "/tmp/d2.yaml": ingress("catchall", "  defaultBackend:\n    service:\n      name: api\n      port:\n        number: 80\n"),
  "/tmp/d3.yaml": ingress("anyhost", "  rules:\n  - http:\n      paths:\n" + path("/docs", "Prefix", "api")),
  "/tmp/d4.yaml": ingress("secure", "  tls:\n  - hosts:\n    - secure.example\n    secretName: secure-tls\n  rules:\n" + rule("secure.example", path("/", "Prefix", "shop"))),
  "/tmp/b1.yaml": ingress("b1", "  rules:\n  - host: shop.example\n    http:\n      paths:\n      - path: /\n        backend:\n          service:\n            name: shop\n            port:\n              number: 80\n"),
  "/tmp/b2.yaml": ingress("b2", "  rules:\n" + rule("shop.example", path("api", "Prefix", "shop"))),
  "/tmp/b3.yaml": ingress("b3", "  rules:\n" + rule("shop.example", path("/", "prefix", "shop"))),
  "/tmp/b4.yaml": ingress("b4", "  rules:\n  - host: shop.example\n    http:\n      paths:\n      - path: /\n        pathType: Prefix\n"),
  "/tmp/b5.yaml": ingress("b5", "  rules:\n  - host: shop.example\n    http:\n      paths:\n      - path: /\n        pathType: Prefix\n        backend:\n          service:\n            name: shop\n"),
  "/tmp/b6.yaml": one("b6", "http://shop.example", "shop"),
  "/tmp/b7.yaml": one("b7", "shop.example:8080", "shop"),
  "/tmp/b8.yaml": ingress("b8", "  rules:\n  - host: shop.example\n    http:\n      paths:\n      - path: /\n        pathType: Prefix\n        backend:\n          serviceName: shop\n          servicePort: 80\n"),
  "/tmp/b10.yaml": ingress("b10", "  ingressClassName: traefik\n"),
  "/tmp/b11.yaml": one("b11", "shop.example", "shop", "number: 80\n              name: http"),
  "/tmp/b12.yaml": ingress("b12", "  rules:\n  - host: shop.example\n    http:\n      paths:\n      - pathType: Prefix\n        backend:\n          service:\n            name: shop\n            port:\n              number: 80\n"),
  "/tmp/b14.yaml": one("b14", '"*.shop.example"', "shop"),
  "/tmp/b15.yaml": one("b15", "shop.example", "Shop"),
  "/tmp/b16.yaml": one("b16", "shop.example", "shop", 'number: "80"'),
  "/tmp/b17.yaml": ingress("b17", "  rules:\n  - host: shop.example\n    http:\n      paths:\n      - path: /\n        pathType: Prefix\n        backend:\n          service:\n            name: shop\n            port: 80\n"),
  "/tmp/b18.yaml": one("b18", "10.0.0.1", "shop"),
  "/tmp/old.yaml": one("shop", "shop.example", "shop").replace("networking.k8s.io/v1", "extensions/v1beta1"),
  "/tmp/old2.yaml": one("shop", "shop.example", "shop").replace("networking.k8s.io/v1", "networking.k8s.io/v1beta1"),
  "/tmp/old3.yaml": one("shop", "shop.example", "shop").replace("networking.k8s.io/v1", "v1"),
};

const NGINX = /<!DOCTYPE html>\n<html>\n<head>\n<title>Welcome to nginx!<\/title>[\s\S]*?<\/html>/g;
const loose = (s) =>
  s
    .replace(NGINX, "<NGINX PAGE>")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, "IP")
    .replace(/\b\d+(m\d+s|s|m|h)\b/g, "AGE")
    .replace(/uid: \S+/g, "uid: UID")
    .replace(/resourceVersion: "\d+"/g, 'resourceVersion: "RV"')
    .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ/g, "TIME")
    .replace(/\n$/, "");
const words = (s) => loose(s).replace(/[ \t]+/g, " ").replace(/ +$/gm, "");
// the capture's script echoed each command through the shell, so its quotes are gone
const key = (line) => line.replace(/^kubectl /, "").replace(/['"]/g, "");

// one node, as the capture's cluster, with the controller k3s starts by itself
const world = async ({ shop = true, api = false } = {}) => {
  const sim = await createSimulation({ ingress: true, nodes: 1, files: FILES });
  const run = (line) => sim.run(line);
  const all = async (line) => (await run(line)).parts.map((p) => p.text).join("");
  const wait = (s) => sim.advance(s * 1000);
  // the n-th answer the real cluster gave to this line, against ours; exact = every space too
  const same = async (line, n = 0, { exact = false, real } = {}) => {
    const answers = REAL[key(line)];
    assert.ok(real !== undefined || (answers && answers[n] !== undefined), `not in the capture: ${key(line)} [${n}]`);
    const want = real ?? answers[n];
    const got = await all(line);
    if (exact) assert.equal(loose(got), loose(want), line);
    else assert.equal(words(got), words(want), line);
  };
  if (shop) {
    await run("kubectl apply -f /tmp/shop.yaml");
    await run("kubectl expose deployment shop --port=80");
    await run("kubectl run client --image=busybox:1.36 --command -- sleep 3600");
  }
  if (api) {
    await run("kubectl apply -f /tmp/api.yaml");
    await run("kubectl expose deployment api --port=80");
  }
  if (shop || api) await wait(30);
  return { sim, run, all, wait, same };
};
const get = (host, rest = "") => `kubectl exec client -- wget -qO- -T 3 --header 'Host: ${host}' http://traefik.kube-system${rest}`;
const NOT_FOUND = "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1\n";
const UNAVAILABLE = "wget: server returned error: HTTP/1.1 503 Service Unavailable\ncommand terminated with exit code 1\n";

test("what the cluster has before any Ingress: the class, marked as the default one, and no Ingress", async () => {
  const w = await world({ shop: false });
  await w.same("kubectl get ingressclass");
  await w.same("kubectl describe ingressclass traefik", 0, { exact: true });
  const yaml = await w.all("kubectl get ingressclass traefik -o yaml");
  assert.equal(loose(yaml).replace(/generation: 1\n  /, "generation: 1\n  "), loose(REAL["get ingressclass traefik -o yaml"][0]));
  for (const line of ["kubectl get ingress", "kubectl get ing", "kubectl get ingresses", "kubectl get ingress -A"]) await w.same(line, 0, { exact: true });
  // traefik's Service, as k3s shows it: a LoadBalancer on the node's own address, ports 80 and 443
  assert.match(await w.all("kubectl get svc traefik -n kube-system"), /^NAME +TYPE +CLUSTER-IP +EXTERNAL-IP +PORT\(S\) +AGE\ntraefik +LoadBalancer +\S+ +192\.168\.1\.1 +80:3\d{4}\/TCP,443:3\d{4}\/TCP +\S+\n$/);
  // a namespace written before the command is the same flag
  assert.equal(await w.all("kubectl -n kube-system get svc traefik"), await w.all("kubectl get svc traefik -n kube-system"));
  w.sim.close();
});

test("kubectl create ingress: the object it makes, the table, describe, and single fields", async () => {
  const w = await world();
  // nothing routes to shop yet: the controller answers 404 itself
  await w.same(get("shop.example"), 0);
  await w.same('kubectl create ingress shop --rule="shop.example/*=shop:80"', 0, { exact: true });
  // ADDRESS is there at once, and the class nobody wrote: the default class is filled in
  await w.same("kubectl get ingress", 1);
  await w.wait(6);
  await w.same("kubectl get ingress", 2);
  await w.same("kubectl get ingress shop");
  await w.same("kubectl get ing shop -o wide");
  await w.same("kubectl get ingress shop -o yaml", 0, { exact: true });
  // the two pods of shop stand in the order the cluster lists them, which is not ours
  const described = await w.all("kubectl describe ingress shop");
  assert.equal(loose(described), loose(REAL["describe ingress shop"][0]));
  assert.equal(await w.all("kubectl describe ing shop"), described);
  for (const field of ["{.spec.rules[0].host}", "{.spec.ingressClassName}", "{.spec.rules[0].http.paths[0].backend.service.name}", "{.spec.rules[0].http.paths[0].pathType}", "{.spec.rules[0].http.paths[0].path}"]) {
    await w.same(`kubectl get ingress shop -o jsonpath=${field}`, 0, { exact: true });
  }
  assert.equal(await w.all("kubectl get ingress shop -o jsonpath={.status.loadBalancer.ingress[0].ip}"), "192.168.1.1");
  await w.same("kubectl get ingress shop -o name", 0, { exact: true });
  await w.same("kubectl get ingress --show-labels");
  await w.same("kubectl get ingress -o custom-columns=NAME:.metadata.name,HOST:.spec.rules[0].host,SERVICE:.spec.rules[0].http.paths[0].backend.service.name");
  await w.same("kubectl get ingress,svc");
  await w.same("kubectl get deploy,svc,ingress");
  // an Ingress is not part of `get all`
  assert.doesNotMatch(await w.all("kubectl get all"), /ingress/);
  await w.same('kubectl create ingress shop --rule="shop.example/*=shop:80"', 1, { exact: true });
  await w.same('kubectl create ing short --rule="shop.example/*=shop:80"', 0, { exact: true });
  await w.same("kubectl delete ingress shop", 0, { exact: true });
  await w.same("kubectl get ingress", 3);
  for (const line of ["kubectl delete ingress shop", "kubectl delete ingress nope", "kubectl describe ingress nope", "kubectl get ingress nope"]) await w.same(line, line === "kubectl delete ingress shop" ? 1 : 0, { exact: true });
  w.sim.close();
});

test("a request through the controller: the Host header decides, and the name in the URL does not", async () => {
  const w = await world();
  await w.run('kubectl create ingress shop --rule="shop.example/*=shop:80"');
  await w.wait(6);
  await w.same(get("shop.example"), 1, { exact: true });
  await w.same(get("shop.example", "/"), 0, { exact: true });
  await w.same("kubectl exec client -- wget -qO- -T 3 http://traefik.kube-system", 1, { exact: true });
  await w.same(get("other.example"), 0, { exact: true });
  await w.same(get("shop.example", "/nope"), 0, { exact: true });
  // a host name has no case and may carry the port
  await w.same(get("SHOP.example"), 0, { exact: true });
  await w.same(get("shop.example:80"), 0, { exact: true });
  await w.same(get("www.shop.example"), 0, { exact: true });
  await w.same(get("shop.example", ".svc.cluster.local"), 0, { exact: true });
  await w.same("kubectl exec client -- wget -qO- -T 3 --header='Host: shop.example' http://traefik.kube-system", 0, { exact: true });
  // traefik is a Service of kube-system, and shop.example is in no DNS at all
  await w.same("kubectl exec client -- wget -qO- -T 3 --header 'Host: shop.example' http://traefik", 0, { exact: true });
  await w.same("kubectl exec client -- wget -qO- -T 3 http://shop.example", 0, { exact: true });
  // a port the Service does not have: silence until the timeout
  await w.same(get("shop.example", ":8080"), 0, { exact: true });
  // the ADDRESS of the Ingress is the node, and the node answers on port 80 as the Service does
  assert.equal(loose(await w.all("kubectl exec client -- wget -qO- -T 3 --header 'Host: shop.example' http://192.168.1.1")), "<NGINX PAGE>");
  assert.equal(await w.all("kubectl exec client -- wget -qO- -T 3 http://192.168.1.1"), NOT_FOUND);
  // what the pod saw: traefik's address as its client, and the caller's in the last field
  const pods = await w.all("kubectl get pods -o wide -A");
  const ip = (name) => new RegExp(`${name}\\S* +\\d/\\d +Running +\\d+ +\\S+ +(\\S+)`).exec(pods)[1];
  const logs = (await w.all("kubectl logs deploy/shop")) + (await w.all(`kubectl logs ${/shop-\S+/.exec((await w.all("kubectl get pods")).split("\n").filter((l) => l.startsWith("shop-"))[1])[0]}`));
  assert.match(logs, new RegExp(`^${ip("traefik-").replaceAll(".", "\\.")} - - \\[[^\\]]+\\] "GET / HTTP/1\\.1" 200 615 "-" "Wget" "${ip("client").replaceAll(".", "\\.")}"$`, "m"));
  assert.match(logs, /\[error\] \d+#\d+: \*\d+ open\(\) "\/usr\/share\/nginx\/html\/nope" failed \(2: No such file or directory\), client: \S+, server: localhost, request: "GET \/nope HTTP\/1\.1", host: "shop\.example"$/m);
  // with the Ingress gone the same request is a 404 again
  await w.run("kubectl delete ingress shop");
  assert.equal(await w.all(get("shop.example")), NOT_FOUND);
  w.sim.close();
});

test("kubectl create ingress --dry-run=client -o yaml: what each form of --rule writes", async () => {
  const w = await world({ shop: false });
  for (const line of [
    'kubectl create ingress shop2 --rule="shop.example/*=shop:80" --dry-run=client -o yaml',
    'kubectl create ingress exact --rule="shop.example/=shop:80" --dry-run=client -o yaml',
    'kubectl create ingress pfx --rule="shop.example/api*=api:80" --dry-run=client -o yaml',
    'kubectl create ingress cls --class=traefik --rule="shop.example/*=shop:80" --dry-run=client -o yaml',
    "kubectl create ingress dflt --default-backend=shop:80 --dry-run=client -o yaml",
    'kubectl create ingress tls --rule="shop.example/*=shop:80,tls=shop-tls" --dry-run=client -o yaml',
    'kubectl create ingress named --rule="shop.example/*=shop:http" --dry-run=client -o yaml',
    'kubectl create ingress nohost --rule="/*=shop:80" --dry-run=client -o yaml',
    'kubectl create ingress two --rule="shop.example/*=shop:80" --rule="api.example/*=api:80" --dry-run=client -o yaml',
  ]) {
    await w.same(line, 0, { exact: true });
  }
  assert.equal(await w.all("kubectl get ingress"), "No resources found in default namespace.\n");
  w.sim.close();
});

test("kubectl create ingress: what kubectl refuses, and what the API server refuses", async () => {
  const w = await world({ shop: false });
  for (const line of [
    "kubectl create ingress bad",
    'kubectl create ingress bad --rule="shop.example"',
    'kubectl create ingress bad --rule="shop.example/*=shop"',
    'kubectl create ingress bad --rule="shop.example=shop:80"',
    'kubectl create ingress bad --rule="shop.example/*=:80"',
    "kubectl create ingress",
    "kubectl create ingress bad --rule",
    'kubectl create ingress bad --rules="shop.example/*=shop:80"',
    'kubectl create ingress bad --rule="http://shop.example/*=shop:80"',
    'kubectl create ingress bad --rule="shop.example:8080/*=shop:80"',
    'kubectl create ingress Bad --rule="shop.example/*=shop:80"',
    'kubectl create ingress bad --rule="Shop.Example/*=shop:80"',
    'kubectl create ingress bad --rule="shop.example/*=shop:99999"',
    'kubectl create ingress bad --rule="shop.example/*=shop:0"',
  ]) {
    await w.same(line, 0, { exact: true });
  }
  // a flag of another `create` is not a flag of this one
  assert.equal(await w.all('kubectl create ingress bad --image=nginx --rule="shop.example/*=shop:80"'), "error: unknown flag: --image\nSee 'kubectl create ingress --help' for usage.\n");
  assert.equal(await w.all("kubectl get ingress"), "No resources found in default namespace.\n");
  w.sim.close();
});

test("the same Ingress as a file: created, unchanged, configured, and the class filled in", async () => {
  const w = await world({ api: true });
  await w.same("kubectl apply -f /tmp/ing.yaml", 0, { exact: true });
  await w.same("kubectl apply -f /tmp/ing.yaml", 1, { exact: true });
  await w.same("kubectl get ingress shop -o yaml", 1, { exact: true });
  await w.same("kubectl get ingress shop -o jsonpath={.spec.ingressClassName}", 1, { exact: true });
  await w.same(get("shop.example", "/index.html"), 0, { exact: true });
  // the file grows three paths: configured; and describe, the real one without its httpd line
  await w.sim.fs.writeFile("/tmp/ing.yaml", FILES["/tmp/paths.yaml"]);
  await w.same("kubectl apply -f /tmp/ing.yaml", 2, { exact: true });
  const real = REAL["describe ingress shop"][2].split("\n").filter((l) => !l.includes("/docs")).join("\n");
  assert.equal(loose(await w.all("kubectl describe ingress shop")), loose(real));
  assert.equal(await w.all("kubectl get ingress shop -o jsonpath={.spec.rules[0].http.paths[*].path}"), "/ /api /status");
  assert.equal(await w.all("kubectl get ingress shop -o jsonpath={.metadata.generation}"), "2");
  // made by `create`, then applied: kubectl's warning about the annotation it did not find
  await w.run('kubectl create ingress made --rule="made.example/*=shop:80"');
  await w.sim.fs.writeFile("/tmp/made.yaml", one("made", "made.example", "shop"));
  assert.match(await w.all("kubectl apply -f /tmp/made.yaml"), /^Warning: resource ingresses\/made is missing the kubectl\.kubernetes\.io\/last-applied-configuration annotation which is required by kubectl apply\./);
  await w.same("kubectl delete ingress --all", 0, { real: 'ingress.networking.k8s.io "made" deleted from default namespace\ningress.networking.k8s.io "shop" deleted from default namespace' });
  w.sim.close();
});

test("paths: the longest one wins, Exact is the whole path, and the path arrives unchanged", async () => {
  const w = await world({ api: true });
  await w.run("kubectl apply -f /tmp/paths.yaml");
  await w.wait(5);
  // /api goes to the Service api, as /api: nginx there has no such file
  await w.same(get("shop.example", "/api"), 0, { exact: true });
  assert.match(await w.all("kubectl logs deploy/api --tail=2"), /"GET \/api HTTP\/1\.1" 404 153 "-" "Wget" "\d+\.\d+\.\d+\.\d+"\n/);
  assert.equal(await w.all("kubectl exec deploy/api -- touch /usr/share/nginx/html/api"), "");
  await w.same(get("shop.example", "/api"), 1, { exact: true });
  assert.equal(await w.all("kubectl exec deploy/api -- sh -c 'echo api answers > /usr/share/nginx/html/api'"), "");
  await w.same(get("shop.example", "/api"), 2, { exact: true });
  for (const rest of ["/api/", "/api/users", "/apix", "/API"]) await w.same(get("shop.example", rest), 0, { exact: true });
  // /api/, /api/users and — traefik's Prefix is a prefix of the text — /apix went to api; /API to shop
  const api = await w.all("kubectl logs deploy/api");
  assert.match(api, /"\/usr\/share\/nginx\/html\/api\/index\.html" is not found \(20: Not a directory\), client: \S+, server: localhost, request: "GET \/api\/ HTTP\/1\.1", host: "shop\.example"/);
  assert.match(api, /open\(\) "\/usr\/share\/nginx\/html\/api\/users" failed \(20: Not a directory\)/);
  assert.match(api, /"GET \/apix HTTP\/1\.1" 404 153/);
  assert.doesNotMatch(api, /GET \/API /);
  await w.run("kubectl exec deploy/api -- sh -c 'echo ok > /usr/share/nginx/html/status'");
  await w.same(get("shop.example", "/status"), 0, { exact: true });
  await w.same(get("shop.example", "/status/"), 0, { exact: true });
  await w.same(get("shop.example", "/status/x"), 0, { exact: true });
  assert.equal(await w.all(`kubectl exec client -- wget -qO- -T 3 --header 'Host: shop.example' "http://traefik.kube-system/status?a=1"`), "ok\n");
  assert.match(await w.all("kubectl logs deploy/api --tail=1"), /"GET \/status\?a=1 HTTP\/1\.1" 200 3 "-" "Wget"/);
  // "/status/" is not the Exact path: it fell to "/", the Service shop, which has no such directory
  const shop = (await w.all("kubectl get pods")).split("\n").filter((l) => l.startsWith("shop-")).map((l) => l.split(" ")[0]);
  const logs = (await Promise.all(shop.map((p) => w.all(`kubectl logs ${p}`)))).join("");
  assert.match(logs, /"\/usr\/share\/nginx\/html\/status\/index\.html" is not found \(2: No such file or directory\)/);
  assert.match(logs, /"GET \/API HTTP\/1\.1" 404 153/);
  w.sim.close();
});

test("what the API server refuses in an Ingress, in its own words", async () => {
  const w = await world({ shop: false });
  for (const f of ["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8", "b10", "b11", "b12", "b15", "b16", "b17", "b18", "old", "old2", "old3"]) {
    await w.same(`kubectl apply -f /tmp/${f}.yaml`, 0, { exact: true });
  }
  assert.equal(await w.all("kubectl get ingress"), "No resources found in default namespace.\n");
  // a wildcard host is a host
  await w.same("kubectl apply -f /tmp/b14.yaml", 0, { exact: true });
  await w.same("kubectl get ingress b14");
  w.sim.close();
});

test("an Ingress that points nowhere: 404 for a Service or a port that is not there, 503 for no pod", async () => {
  const w = await world({ api: true });
  await w.run("kubectl apply -f /tmp/paths.yaml");
  // the Service does not exist: the table shows nothing wrong, describe does
  await w.same("kubectl apply -f /tmp/c1.yaml", 0, { exact: true });
  await w.wait(5);
  assert.match(await w.all("kubectl get ingress ghost"), /ghost +traefik +ghost\.example +192\.168\.1\.1 +80 +5s/);
  await w.same("kubectl describe ingress ghost", 0, { exact: true });
  await w.same(get("ghost.example"), 0, { exact: true });
  // the Service is there and no pod is behind it
  await w.run("kubectl apply -f /tmp/empty-svc.yaml");
  await w.run("kubectl apply -f /tmp/c2.yaml");
  await w.wait(5);
  await w.same("kubectl describe ingress empty", 0, { exact: true });
  await w.same("kubectl get endpoints empty");
  await w.same(get("empty.example"), 0, { exact: true });
  // a port the Service does not have: describe still lists the pods, and the request is a 404
  await w.run("kubectl apply -f /tmp/c3.yaml");
  await w.wait(5);
  assert.equal(loose(await w.all("kubectl describe ingress port")), loose(REAL["describe ingress port"][0]));
  await w.same(get("port.example"), 0, { exact: true });
  // a port by a name the Service's port does not carry
  await w.run("kubectl apply -f /tmp/c4.yaml");
  await w.wait(5);
  assert.equal(loose(await w.all("kubectl describe ingress named")), loose(REAL["describe ingress named"][0]));
  await w.same(get("named.example"), 0, { exact: true });
  await w.same("kubectl get svc shop -o jsonpath={.spec.ports[0].name}", 0, { exact: true });
  // scaled to nothing: 503 for "/", and "/api" still answers; then back
  await w.run("kubectl exec deploy/api -- sh -c 'echo api answers > /usr/share/nginx/html/api'");
  await w.run("kubectl scale deployment shop --replicas=0");
  await w.wait(8);
  const real = (n) => REAL["describe ingress shop"][n].split("\n").filter((l) => !l.includes("/docs")).join("\n");
  assert.equal(loose(await w.all("kubectl describe ingress shop")), loose(real(3)));
  assert.equal(await w.all(get("shop.example")), UNAVAILABLE);
  assert.equal(await w.all(get("shop.example", "/api")), "api answers\n");
  await w.same("kubectl get endpoints shop");
  await w.run("kubectl scale deployment shop --replicas=2");
  await w.wait(20);
  assert.equal(loose(await w.all(get("shop.example"))), "<NGINX PAGE>");
  // the Service under a live Ingress deleted, and made again
  await w.run("kubectl delete svc api");
  await w.wait(5);
  assert.equal(loose(await w.all("kubectl describe ingress shop")), loose(real(5)));
  assert.equal(await w.all(get("shop.example", "/api")), NOT_FOUND);
  await w.run("kubectl expose deployment api --port=80");
  await w.wait(5);
  assert.equal(await w.all(get("shop.example", "/api")), "api answers\n");
  w.sim.close();
});

test("the class and the namespace: who serves an Ingress, and where its Services are looked for", async () => {
  const w = await world();
  await w.run("kubectl apply -f /tmp/c5.yaml");
  await w.wait(6);
  // a class nobody serves: no ADDRESS, an empty status, 404
  await w.same("kubectl get ingress other");
  assert.equal(loose(await w.all("kubectl describe ingress other")), loose(REAL["describe ingress other"][0]));
  await w.same(get("other.example"), 0, { exact: true });
  await w.same("kubectl get ingress other -o jsonpath={.status}", 0, { exact: true });
  // no class written, in a file or with `create`: the default class
  await w.run("kubectl apply -f /tmp/c6.yaml");
  await w.wait(6);
  await w.same("kubectl get ingress noclass");
  await w.same("kubectl get ingress noclass -o jsonpath={.spec.ingressClassName}", 0, { exact: true });
  assert.equal(loose(await w.all(get("noclass.example"))), "<NGINX PAGE>");
  await w.run('kubectl create ingress viacreate --rule="viacreate.example/*=shop:80"');
  await w.same("kubectl get ingress viacreate -o jsonpath={.spec.ingressClassName}", 0, { exact: true });
  // an Ingress finds Services in its own namespace only
  await w.run("kubectl create namespace staging");
  await w.same('kubectl -n staging create ingress shop --rule="staging.example/*=shop:80"', 0, { exact: true });
  await w.wait(5);
  await w.same("kubectl -n staging get ingress");
  await w.same("kubectl -n staging describe ingress shop", 0, { exact: true });
  await w.same(get("staging.example"), 0, { exact: true });
  const every = await w.all("kubectl get ingress -A");
  assert.deepEqual(every.split("\n").map((l) => l.split(/ +/).slice(0, 5).join(" ")).filter(Boolean), [
    "NAMESPACE NAME CLASS HOSTS ADDRESS",
    "default noclass traefik noclass.example 192.168.1.1",
    "default other nginx other.example 80",
    "default viacreate traefik viacreate.example 192.168.1.1",
    "staging shop traefik staging.example 192.168.1.1",
  ]);
  assert.equal(await w.all("kubectl get ingress --all-namespaces"), every);
  w.sim.close();
});

test("several hosts in one Ingress, a default backend, no host, and tls", async () => {
  const w = await world({ api: true });
  // the capture's hosts c and d led to an httpd, which is not an image here: api stands in for it
  const viaApi = (s) => s.replaceAll("docs:80", "api:80");
  await w.run("kubectl apply -f /tmp/d1.yaml");
  await w.wait(5);
  await w.same("kubectl get ingress hosts");
  assert.equal(loose(await w.all("kubectl describe ingress hosts")), loose(viaApi(REAL["describe ingress hosts"][0])));
  assert.equal(loose(await w.all(get("a.example"))), "<NGINX PAGE>");
  await w.same("kubectl delete ingress hosts", 0, { exact: true });
  // a default backend and no rule: HOSTS *, no ADDRESS, and every host is answered
  await w.run("kubectl apply -f /tmp/d2.yaml");
  await w.wait(5);
  await w.same("kubectl get ingress catchall");
  assert.equal(loose(await w.all("kubectl describe ingress catchall")), loose(viaApi(REAL["describe ingress catchall"][0])));
  assert.equal(loose(await w.all("kubectl exec client -- wget -qO- -T 3 http://traefik.kube-system")), "<NGINX PAGE>");
  assert.equal(loose(await w.all(get("anything.example"))), "<NGINX PAGE>");
  await w.run("kubectl delete ingress catchall");
  // a rule without a host
  await w.run("kubectl apply -f /tmp/d3.yaml");
  await w.wait(5);
  await w.same("kubectl get ingress anyhost");
  assert.equal(loose(await w.all("kubectl describe ingress anyhost")), loose(viaApi(REAL["describe ingress anyhost"][0])));
  await w.same("kubectl exec client -- wget -qO- -T 3 http://traefik.kube-system/docs", 0, { exact: true });
  await w.run("kubectl delete ingress anyhost");
  // tls: 443 joins PORTS, and describe names the secret (which need not exist)
  await w.run("kubectl apply -f /tmp/d4.yaml");
  await w.wait(5);
  await w.same("kubectl get ingress secure");
  assert.equal(loose(await w.all("kubectl describe ingress secure")), loose(REAL["describe ingress secure"][0]));
  w.sim.close();
});

test("a cluster made without the controller has the kind and nobody to serve it", async () => {
  // not captured: the earlier levels' cluster is started with traefik disabled. No class is
  // filled in, no address is written, and the name traefik.kube-system does not exist.
  const sim = await createSimulation({ files: FILES });
  const all = async (line) => (await sim.run(line)).parts.map((p) => p.text).join("");
  assert.equal(await all("kubectl get ingressclass"), "No resources found\n");
  assert.equal(await all("kubectl apply -f /tmp/ing.yaml"), "ingress.networking.k8s.io/shop created\n");
  assert.match(await all("kubectl get ingress"), /^NAME +CLASS +HOSTS +ADDRESS +PORTS +AGE\nshop +<none> +shop\.example +80 +0s\n$/);
  assert.equal(await all("kubectl get svc traefik -n kube-system"), 'Error from server (NotFound): services "traefik" not found\n');
  sim.close();
});

// ---- the second and third runs -------------------------------------------------------------
const app = (name) => `${deploy(name, 1)}---\napiVersion: v1\nkind: Service\nmetadata:\n  name: ${name}\nspec:\n  selector:\n    app: ${name}\n  ports:\n  - port: 80\n`;
const says = (d, file, text) => `kubectl exec deploy/${d} -- sh -c 'echo ${text} > /usr/share/nginx/html/${file}'`;
// the lessons' world: shop and api, one pod each, each saying who it is; requests go to the node's address
const lessons = async () => {
  const sim = await createSimulation({
    ingress: true,
    nodes: 1,
    files: {
      "/tmp/shop.yaml": app("shop"),
      "/tmp/api.yaml": app("api"),
      "/tmp/ingress.yaml": ingress("shop", "  rules:\n" + rule("shop.example", path("/", "Prefix", "shop"), path("/api", "Prefix", "api"))),
      "/tmp/status.yaml": ingress("shop", "  rules:\n" + rule("shop.example", path("/", "Prefix", "shop"), path("/status", "Exact", "api"))),
      "/tmp/healthz.yaml": ingress("shop", "  rules:\n" + rule("shop.example", path("/", "Prefix", "shop"), path("/healthz", "Exact", "api"))),
    },
  });
  const all = async (line) => (await sim.run(line)).parts.map((p) => p.text).join("");
  const wait = (s) => sim.advance(s * 1000);
  for (const line of ["kubectl apply -f /tmp/shop.yaml", "kubectl apply -f /tmp/api.yaml", "kubectl run client --image=busybox:1.36 --command -- sleep 3600"]) await all(line);
  await wait(30);
  for (const line of [says("shop", "index.html", "shop: home page"), says("api", "index.html", "api: home page"), says("api", "api", "api: orders"), says("api", "status", "api: ok"), says("api", "healthz", "api: healthy")]) assert.equal(await all(line), "");
  // the n-th real answer of run B or C to a line, against ours (the real node is 172.17.0.2, ours 192.168.1.1)
  const same = async (table, line, n = 0, exact = true) => {
    const k = key(line).replace("192.168.1.1", "172.17.0.2");
    assert.ok(table[k] && table[k][n] !== undefined, `not in the capture: ${k} [${n}]`);
    const got = await all(line);
    if (exact) assert.equal(loose(got), loose(table[k][n]), line);
    else assert.equal(words(got), words(table[k][n]), line);
  };
  return { sim, all, wait, same };
};
const ask = (rest = "", host = "shop.example") => `kubectl exec client -- wget -qO- --header 'Host: ${host}' http://192.168.1.1${rest}`;

test("the lessons as taught: two --rule for one host are one rule with two paths, and each Service says who it is", async () => {
  const w = await lessons();
  await w.same(REAL_B, "kubectl get ingressclasses", 0, false);
  // quoted, as in a shell: the backslash before each dot of the name must reach kubectl
  await w.same(REAL_B, "kubectl get ingressclass traefik -o jsonpath='{.metadata.annotations.ingressclass\\.kubernetes\\.io/is-default-class}'");
  await w.same(REAL_B, 'kubectl create ingress shop --rule="shop.example/*=shop:80" --rule="shop.example/api*=api:80"');
  await w.same(REAL_B, "kubectl get ingress shop -o yaml");
  await w.wait(5);
  assert.equal(await w.all(ask()), "shop: home page\n");
  assert.equal(await w.all(ask("/api")), "api: orders\n");
  assert.equal(await w.all(ask("/api/users")), NOT_FOUND);
  assert.match(await w.all("kubectl logs deploy/api --tail=1"), /"GET \/api\/users HTTP\/1\.1" 404 153 "-" "Wget" "\d+\.\d+\.\d+\.\d+"\n$/);
  // the forms TYPE/NAME, and a kind that cannot be scaled
  assert.equal(loose(await w.all("kubectl describe ingress/shop")), loose(await w.all("kubectl describe ingress shop")));
  await w.same(REAL_B, "kubectl scale ingress shop --replicas=1");
  await w.same(REAL_C, "kubectl scale pod client --replicas=2");
  await w.same(REAL_C, "kubectl scale service shop --replicas=2");
  await w.same(REAL_B, "kubectl delete ingress/shop");
  // the same two rules the other way round are the same object
  await w.all('kubectl create ingress shop --rule="shop.example/api*=api:80" --rule="shop.example/*=shop:80"');
  await w.same(REAL_B, "kubectl get ingress shop -o jsonpath={.spec.rules[*].host}");
  assert.equal(await w.all(ask("/api")), "api: orders\n");
  await w.all("kubectl delete ingress shop");
  // -f forgotten, and -f without its file
  await w.same(REAL_B, "kubectl apply /tmp/ingress.yaml");
  await w.same(REAL_C, "kubectl apply");
  await w.same(REAL_C, "kubectl apply -f");
  await w.same(REAL_B, "kubectl get class");
  w.sim.close();
});

test("the lessons as taught: a class nobody serves, a Service made after its Ingress, and the namespace", async () => {
  const w = await lessons();
  await w.all('kubectl create ingress shop --class=nginx --rule="shop.example/*=shop:80"');
  await w.wait(10);
  await w.same(REAL_B, "kubectl get ingress", 5, false);
  assert.equal(await w.all(ask()), NOT_FOUND);
  await w.all("kubectl delete ingress shop");
  await w.all('kubectl create ingress shop --class=default --rule="shop.example/*=shop:80"');
  await w.same(REAL_B, "kubectl get ingress", 6, false);
  await w.all("kubectl delete ingress shop");
  // the Service named by the rule comes later, and the rule starts to work
  await w.all('kubectl create ingress shop --rule="shop.example/*=orders:80"');
  await w.wait(5);
  assert.equal(await w.all(ask()), NOT_FOUND);
  await w.same(REAL_B, "kubectl expose deployment api --port=80 --name=orders");
  await w.wait(5);
  assert.equal(await w.all(ask()), "api: home page\n");
  await w.all("kubectl delete ingress shop");
  // a Service of another namespace cannot be named in a rule at all
  await w.same(REAL_B, 'kubectl create ingress shop --rule="staging.example/*=staging/shop:80"');
  await w.same(REAL_B, 'kubectl create ingress shop --rule="staging.example/*=shop.staging:80"');
  await w.all("kubectl create namespace staging");
  await w.all("kubectl apply -f /tmp/shop.yaml -n staging");
  await w.wait(20);
  await w.all('kubectl create ingress shop -n staging --rule="staging.example/*=shop:80"');
  await w.all('kubectl create ingress shop --rule="old.example/*=shop:80"');
  await w.wait(10);
  await w.same(REAL_B, "kubectl get ingress -A", 0, false);
  await w.same(REAL_B, "kubectl get ingress -n staging", 0, false);
  w.sim.close();
});

test("which rule wins: an Exact path of eight characters beats the Prefix /, and a Prefix beats the Exact of the same path", async () => {
  const w = await lessons();
  // six fresh starts of the rule on the real cluster, the same three answers every time
  for (let n = 0; n < 6; n++) {
    await w.all("kubectl apply -f /tmp/healthz.yaml");
    await w.wait(6);
    await w.same(REAL_C, ask("/healthz"), n);
    await w.same(REAL_C, ask("/healthz/"), n);
    await w.same(REAL_C, ask("/"), n);
    await w.all("kubectl delete ingress shop");
    await w.wait(4);
  }
  // Prefix /api for api and Exact /api for shop: traefik's rule for the Prefix is the longer one
  await w.all('kubectl create ingress shop --rule="shop.example/api*=api:80" --rule="shop.example/api=shop:80"');
  await w.wait(6);
  await w.same(REAL_C, ask("/api"), 0);
  await w.all("kubectl delete ingress shop");
  // Exact /status against Prefix /: the two rules are equally long, and the real cluster sent
  // /status to api after two of its six starts and to shop after four. Not pinned to either:
  // only that both answers were seen there, and that ours is one of them.
  const seen = new Set(REAL_C[key(ask("/status")).replace("192.168.1.1", "172.17.0.2")]);
  assert.deepEqual([...seen].sort(), ["api: ok", NOT_FOUND.replace(/\n$/, "")].sort());
  await w.all("kubectl apply -f /tmp/status.yaml");
  await w.wait(6);
  assert.ok(seen.has((await w.all(ask("/status"))).replace(/\n$/, "")));
  w.sim.close();
});

test("a deleted Ingress is a 404 again, and a Deployment scaled to nothing a 503", async () => {
  const w = await lessons();
  await w.all('kubectl create ingress shop --rule="shop.example/*=shop:80"');
  await w.wait(8);
  assert.equal(await w.all(ask()), "shop: home page\n");
  await w.all("kubectl delete ingress shop");
  // (a real traefik takes a change up within a second or two: right after `create` the real
  // answer was still 404, and after a `delete` it was once still the page. Asked 30 s later:)
  await w.wait(30);
  await w.same(REAL_C, ask(), 8);
  await w.all('kubectl create ingress shop --rule="shop.example/*=shop:80"');
  await w.all("kubectl scale deployment shop --replicas=0");
  await w.wait(10);
  await w.same(REAL_C, ask(), 9);
  // the line of `describe` for the path, as the real cluster printed it with no pod behind shop
  assert.equal(REAL_B["describe ingress shop | grep shop:80"][0], "                /   shop:80 ()");
  assert.ok((await w.all("kubectl describe ingress shop")).split("\n").includes(REAL_B["describe ingress shop | grep shop:80"][0]));
  w.sim.close();
});
