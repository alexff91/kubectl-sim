// Level 1 "Pods" of the Kubernetes course, checked against what a real
// cluster printed. Every quoted line below comes from kubectl on k3s v1.34.1
// (rancher/k3s:v1.34.1-k3s1), captured on 15 Dec 2026 by running the same
// commands. Node names, IPs, container IDs and ages differ between a real
// cluster and the simulator, so those parts are matched loosely.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";

const POD_YAML = `apiVersion: v1
kind: Pod
metadata:
  name: web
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
  sim = await createSimulation({
    files: {
      "pod.yaml": POD_YAML,
      "bad.yaml": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: Web\nspec:\n  containers:\n  - name: nginx\n    image: nginx:1.25\n",
      "kind.yaml": "apiVersion: v1\nkind: pod\nmetadata:\n  name: web2\nspec:\n  containers:\n  - name: nginx\n    image: nginx:1.25\n",
      "noimg.yaml": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: web3\nspec:\n  containers:\n  - name: nginx\n",
    },
  });
});
after(() => sim.close());

const run = (line) => sim.run(line);

test("right after kubectl run the pod is Pending / ContainerCreating (k3s v1.34.1)", async () => {
  assert.equal((await run("kubectl run starting --image=nginx:1.25")).stdout, "pod/starting created\n");
  // k3s: "web    0/1     ContainerCreating   0          0s" (STATUS column)
  const get = await run("kubectl get pods starting");
  assert.equal(get.stdout, "NAME       READY   STATUS              RESTARTS   AGE\nstarting   0/1     ContainerCreating   0          0s\n");
  const wide = await run("kubectl get pods starting -o wide");
  assert.match(wide.stdout, /\nstarting +0\/1 +ContainerCreating +0 +0s +<none> +node-\d +<none> +<none>\n/);
  const d = (await run("kubectl describe pod starting")).stdout;
  // k3s:
  //   Name:             web
  //   Namespace:        default
  //   Priority:         0
  //   Service Account:  default
  //   Status:           Pending
  //       State:          Waiting
  //         Reason:       ContainerCreating
  assert.match(d, /^Name: {13}starting\nNamespace: {8}default\nPriority: {9}0\nService Account: {2}default\nNode: {13}node-\d\/\S+\n/);
  assert.match(d, /\nStatus: {11}Pending\n/);
  assert.match(d, /\n    State: {10}Waiting\n      Reason: {7}ContainerCreating\n    Ready: {10}False\n/);
  // k3s: Error from server (BadRequest): container "web" in pod "web" is waiting to start: ContainerCreating
  const logs = await run("kubectl logs starting");
  assert.equal(logs.stderr, 'Error from server (BadRequest): container "starting" in pod "starting" is waiting to start: ContainerCreating\n');
  assert.equal(logs.code, 1);
  // k3s: error: Internal error occurred: unable to upgrade connection: container not found ("web")
  const ex = await run("kubectl exec starting -- nginx -v");
  assert.equal(ex.stderr, 'error: Internal error occurred: unable to upgrade connection: container not found ("starting")\n');
  assert.equal(ex.code, 1);
  await run("kubectl delete pod starting");
});

test("missing pod: get, describe and logs word it differently (k3s v1.34.1)", async () => {
  // k3s: Error from server (NotFound): pods "nope" not found
  assert.equal((await run("kubectl get pod nope")).stderr, 'Error from server (NotFound): pods "nope" not found\n');
  assert.equal((await run("kubectl describe pod nope")).stderr, 'Error from server (NotFound): pods "nope" not found\n');
  // k3s: error: error from server (NotFound): pods "nope" not found in namespace "default"
  const logs = await run("kubectl logs nope");
  assert.equal(logs.stderr, 'error: error from server (NotFound): pods "nope" not found in namespace "default"\n');
  assert.equal(logs.code, 1);
});

test("run --dry-run=client -o yaml has no creationTimestamp: null (k3s v1.34.1)", async () => {
  // k3s v1.34.1, verbatim:
  const real = `apiVersion: v1
kind: Pod
metadata:
  labels:
    run: web
  name: web
spec:
  containers:
  - image: nginx:1.25
    name: web
    resources: {}
  dnsPolicy: ClusterFirst
  restartPolicy: Always
status: {}
`;
  assert.equal((await run("kubectl run web --image=nginx:1.25 --dry-run=client -o yaml")).stdout, real);
  // Same struct tag (ObjectMeta.CreationTimestamp is omitzero in apimachinery
  // v0.34.1), so the other client-side generators drop it too.
  for (const line of [
    "kubectl create deployment d --image=nginx:1.25 --dry-run=client -o yaml",
    "kubectl create namespace n --dry-run=client -o yaml",
    "kubectl create configmap c --from-literal=a=b --dry-run=client -o yaml",
    "kubectl create secret generic s --from-literal=a=b --dry-run=client -o yaml",
  ]) {
    assert.doesNotMatch((await run(line)).stdout, /creationTimestamp/, line);
  }
});

test("apply a pod, exec nginx -v and cat /etc/hostname, events (k3s v1.34.1)", async () => {
  // k3s: pod/web created, then pod/web unchanged
  assert.equal((await run("kubectl apply -f pod.yaml")).stdout, "pod/web created\n");
  assert.equal((await run("kubectl apply -f pod.yaml")).stdout, "pod/web unchanged\n");
  await sim.advance(15_000);
  // k3s:
  //   NAME   READY   STATUS    RESTARTS   AGE
  //   web    1/1     Running   0          15s
  assert.equal((await run("kubectl get pods -l app=web")).stdout, "NAME   READY   STATUS    RESTARTS   AGE\nweb    1/1     Running   0          15s\n");
  // k3s: No resources found in default namespace.
  assert.equal((await run("kubectl get pods -l app=api")).stderr, "No resources found in default namespace.\n");

  // nginx -v writes to stderr; nginx:1.25 is 1.25.5.
  const v = await run("kubectl exec web -- nginx -v");
  assert.deepEqual([v.stdout, v.stderr, v.code], ["", "nginx version: nginx/1.25.5\n", 0]);
  const h = await run("kubectl exec web -- cat /etc/hostname");
  assert.deepEqual([h.stdout, h.code], ["web\n", 0]);
  const other = await run("kubectl exec web -- foo");
  assert.equal(other.code, 1);
  assert.match(other.stderr, /exec: "foo": executable file not found in \$PATH/);

  const d = (await run("kubectl describe pod web")).stdout;
  // k3s:
  //   Normal  Pulled     36s   kubelet  Container image "nginx:1.25" already present on machine
  //   Normal  Created    ...   kubelet  Created container: nginx
  //   Normal  Started    ...   kubelet  Started container nginx
  assert.match(d, /  Normal  Pulled +\S+ +kubelet +Container image "nginx:1\.25" already present on machine\n/);
  assert.match(d, /  Normal  Created +\S+ +kubelet +Created container: nginx\n/);
  assert.match(d, /  Normal  Started +\S+ +kubelet +Started container nginx\n/);
  const ev = (await run("kubectl get events")).stdout;
  assert.match(ev, /Normal +Created +pod\/web +Created container: nginx\n/);
  assert.doesNotMatch(ev, /can be accessed by the pod|Container created|Container started/);
});

test("changing a pod's image restarts the container; changing its port is forbidden (k3s v1.34.1)", async () => {
  await sim.fs.writeFile("pod.yaml", POD_YAML.replace("nginx:1.25", "nginx:1.26"));
  // k3s: pod/web configured
  assert.equal((await run("kubectl apply -f pod.yaml")).stdout, "pod/web configured\n");
  await sim.advance(20_000);
  // k3s: web    1/1     Running   1 (20s ago)   36s
  assert.match((await run("kubectl get pods web")).stdout, /\nweb +1\/1 +Running +1 \(\d+s ago\) +\d+s\n/);
  const d = (await run("kubectl describe pod web")).stdout;
  // k3s:
  //       Last State:     Terminated
  //         Reason:       Completed
  //         Exit Code:    0
  //       Restart Count:  1
  //   Normal  Killing    20s   kubelet   Container nginx definition changed, will be restarted
  assert.match(d, /\n    Image: {10}nginx:1\.26\n/);
  assert.match(d, /\n    Last State: {5}Terminated\n      Reason: {7}Completed\n      Exit Code: {4}0\n/);
  assert.match(d, /\n    Restart Count: {2}1\n/);
  assert.match(d, /  Normal  Killing +\S+ +kubelet +Container nginx definition changed, will be restarted\n/);
  assert.match(d, /  Normal  Created +\S+ \(x2 over \S+\) +kubelet +Created container: nginx\n/);

  await sim.fs.writeFile("pod.yaml", POD_YAML.replace("nginx:1.25", "nginx:1.26").replace("containerPort: 80", "containerPort: 8080"));
  const r = await run("kubectl apply -f pod.yaml");
  // k3s, first line of the error (a spec diff follows on a real cluster):
  assert.equal(
    r.stderr,
    "The Pod \"web\" is invalid: spec: Forbidden: pod updates may not change fields other than `spec.containers[*].image`,`spec.initContainers[*].image`,`spec.activeDeadlineSeconds`,`spec.tolerations` (only additions to existing tolerations),`spec.terminationGracePeriodSeconds` (allow it to be set to 1 if it was previously negative)\n",
  );
  assert.equal(r.code, 1);
  assert.match((await run("kubectl get pod web -o yaml")).stdout, /\n    - containerPort: 80\n/);
});

test("invalid pod manifests are rejected with the API server's words (k3s v1.34.1)", async () => {
  const bad = await run("kubectl apply -f bad.yaml");
  // k3s (this bullet; on a fresh create it is the only error):
  assert.equal(
    bad.stderr,
    `The Pod "Web" is invalid: metadata.name: Invalid value: "Web": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')\n`,
  );
  const kind = await run("kubectl apply -f kind.yaml");
  // k3s (its scheme path says v1.34.1-k3s1; upstream says v1.34.1):
  // Error from server (BadRequest): error when creating "/tmp/kind.yaml": pod in version "v1" cannot be handled as a Pod: no kind "pod" is registered for version "v1" in scheme "k8s.io/apimachinery@v1.34.1-k3s1/pkg/runtime/scheme.go:110"
  assert.equal(
    kind.stderr,
    'Error from server (BadRequest): error when creating "kind.yaml": pod in version "v1" cannot be handled as a Pod: no kind "pod" is registered for version "v1" in scheme "k8s.io/apimachinery@v1.34.1/pkg/runtime/scheme.go:110"\n',
  );
  assert.equal(kind.code, 1);
  // k3s: The Pod "web3" is invalid: spec.containers[0].image: Required value
  assert.equal((await run("kubectl apply -f noimg.yaml")).stderr, 'The Pod "web3" is invalid: spec.containers[0].image: Required value\n');
});

test("a tag that does not exist: ErrImagePull event and logs (k3s v1.34.1)", async () => {
  // k3s: pod/broken created
  assert.equal((await run("kubectl run broken --image=nginx:1.2.3")).stdout, "pod/broken created\n");
  await sim.advance(30_000);
  // k3s: broken   0/1     ErrImagePull   0          30s
  assert.match((await run("kubectl get pods broken")).stdout, /\nbroken +0\/1 +(ErrImagePull|ImagePullBackOff) +0 +30s\n/);
  const d = (await run("kubectl describe pod broken")).stdout;
  // k3s:
  //   Warning  Failed     17s (x2 over 30s)  kubelet  Failed to pull image "nginx:1.2.3": rpc error: code = NotFound desc = failed to pull and unpack image "docker.io/library/nginx:1.2.3": failed to resolve reference "docker.io/library/nginx:1.2.3": docker.io/library/nginx:1.2.3: not found
  assert.match(
    d,
    / kubelet +Failed to pull image "nginx:1\.2\.3": rpc error: code = NotFound desc = failed to pull and unpack image "docker\.io\/library\/nginx:1\.2\.3": failed to resolve reference "docker\.io\/library\/nginx:1\.2\.3": docker\.io\/library\/nginx:1\.2\.3: not found\n/,
  );
  assert.match(d, /  Warning  Failed +\S+ \(x2 over \S+\) +kubelet +Error: ErrImagePull\n/);
  // k3s: Error from server (BadRequest): container "broken" in pod "broken" is waiting to start: image can't be pulled
  const logs = await run("kubectl logs broken");
  assert.equal(logs.stderr, `Error from server (BadRequest): container "broken" in pod "broken" is waiting to start: image can't be pulled\n`);
  assert.equal(logs.code, 1);
});
