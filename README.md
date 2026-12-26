# kubectl-sim

A `kubectl` you can run without a cluster. It parses a kubectl command line and
runs it against [Webernetes](https://github.com/ngrok/webernetes), ngrok's
simulated Kubernetes cluster that lives entirely in JavaScript. The result is the
text a real `kubectl` would print: same columns, same `describe` layout, same error
messages.

```js
const r = await kubectl.run("kubectl get pods -o wide");
// { stdout: "NAME                   READY   STATUS    RESTARTS   AGE ...", stderr: "", code: 0 }
```

It was written for the hands-on levels of the
[dfd.academy Kubernetes course](https://dfd.academy/courses/#kubernetes): Pods,
Deployments, Services, ConfigMaps and Secrets, probes, requests and limits (and a scheduler that counts them),
rollouts and rollbacks, and the classic broken-pod drills — `CrashLoopBackOff`,
`OOMKilled`, `describe`, `logs --previous`, events. It runs the same in Node and in
a browser page, and the cluster clock can be paused and stepped, so a lesson (or
a test) can jump five minutes ahead in a few milliseconds.

## Install

Not on npm. Install from GitHub:

```sh
npm install github:alexff91/kubectl-sim
```

It depends on `@ngrok/webernetes`, pinned to an exact version (0.6.1) because
Webernetes describes itself as experimental and its internals change.

## Node

```js
import { createSimulation } from "kubectl-sim";

const sim = await createSimulation({
  files: {
    "web.yaml": `
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 3
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
      - name: nginx
        image: nginx:1.25
`,
  },
});

console.log((await sim.run("kubectl apply -f web.yaml")).stdout);
// deployment.apps/web created

await sim.advance(10_000); // ten seconds of cluster time
console.log((await sim.run("kubectl get pods")).stdout);

await sim.close();
```

`createSimulation(options)` builds a three-node cluster (seed 1, so names and IPs
repeat from run to run), registers the course images, and returns:

| Field | What it is |
|---|---|
| `run(line)` | Run one command line. Resolves to `{ stdout, stderr, code }`. Never throws for a kubectl error; `code` is 1 as in kubectl. |
| `advance(ms)` | Move cluster time forward. With the default `paused: true`, nothing happens between calls unless you advance. |
| `fs` | The virtual file system `apply -f` reads from (`readFile`, `writeFile`, `removeFile`, `listDir`, `list`). |
| `cluster` | The Webernetes `Cluster`, for anything kubectl-sim does not cover. |
| `kubectl` | The object behind `run`. |
| `close()` | Stop the cluster. |

Options: `paused` (default `true`; pass `false` to let time run at wall-clock
speed, as the browser demo does), `files` (initial contents of the virtual FS),
`images` (extra Webernetes image classes), `ingress` (default `false`; `true` starts
the cluster with its ingress controller, see "Ingress" below), and any `Cluster`
option such as `seed` or `nodes`.

Commands that wait in real kubectl (`rollout status`, `delete`) advance the
paused clock themselves, so `run("kubectl rollout status deployment/web")` returns
when the rollout is done, in simulated time.

### Your own cluster or file system

```js
import { Cluster } from "@ngrok/webernetes";
import { createKubectl, courseImages } from "kubectl-sim";

const cluster = new Cluster({ seed: 7 });
for (const img of courseImages()) cluster.registerImage(img);
await cluster.init();

const kubectl = createKubectl(cluster, {
  fs: { readFile: async (path) => myFiles[path] }, // sync or async; listDir is optional
  namespace: "default",
});
```

`createKubectl` installs the compatibility layer (see below) on the cluster the
first time; calling it twice is safe.

## Browser

Webernetes imports two npm packages (`buffer`, `events`), so the browser needs a
bundle. One step:

```sh
npm install
npm run build:browser   # esbuild -> dist/kubectl-sim.browser.js (about 620 KB, 175 KB gzip)
python3 -m http.server 8000
# open http://localhost:8000/examples/browser.html
```

`examples/browser.html` is a terminal in one page, without a framework: an input
line, history on the arrow keys, buttons with example commands, the two YAML files
it can apply, and "+30 s" / "+5 min" buttons that fast-forward the cluster. It
imports the bundle with a plain `<script type="module">`:

```js
import { createSimulation } from "../dist/kubectl-sim.browser.js";
const sim = await createSimulation({ paused: false, files: { "web.yaml": "..." } });
const { stdout, stderr } = await sim.run("kubectl get pods");
```

The build also writes `dist/webernetes-LICENSE` and `dist/webernetes-NOTICE`.
Keep them next to the bundle wherever you serve it (see Licences).

## Commands

Prefix `kubectl` or `k` is optional. Every command takes `-n/--namespace`.

| Command | Flags and forms |
|---|---|
| `get` | pods/po, deployments/deploy, replicasets/rs, services/svc, endpointslices, endpoints/ep, configmaps/cm, secrets, ingresses/ing, ingressclasses, namespaces/ns, nodes/no, events/ev, `all`; several types at once (`get deploy,svc`), `TYPE/NAME`; `-A`, `-l`, `-o wide\|yaml\|json\|name`, `-o jsonpath='{.data.KEY}'` (fields, `[N]`, `[*]`, `[?(@.type=="Ready")]`, quoted text), `--field-selector` (events by `involvedObject.name`, `type`, `reason`; pods by `status.phase`, `spec.nodeName`; anything by `metadata.name`), `--show-labels`, `--no-headers`, `--sort-by`, `--ignore-not-found` |
| `describe` | pod, deployment, replicaset, service, endpointslice, ingress, ingressclass, node with the real layout; other kinds with a generic one; `-l`, `-A` |
| `logs` | `POD`, `deploy/NAME`, `-c`, `-p/--previous`, `--tail`, `--timestamps` |
| `events` | `--for KIND/NAME`, `--types=Normal,Warning`, `-A`, `-n`, `--no-headers` |
| `apply` | `-f FILE`, `-f DIR` (with `-R`), multi-document YAML or JSON, `List`; `--dry-run=client`, `-o yaml\|json\|name`; created / configured / unchanged |
| `create` | `-f FILE`; `deployment NAME --image --replicas --port`; `namespace`; `configmap NAME --from-literal --from-file --from-env-file`; `secret generic NAME --from-literal --from-file --from-env-file`; `ingress NAME --rule=host/path=service:port[,tls[=secret]] --class --default-backend --annotation` (its own flags only); `--dry-run=client -o yaml` |
| `run` | `NAME --image`, `--restart`, `--port`, `--env`, `--labels`, `--command -- ...`, `--dry-run=client -o yaml` |
| `scale` | `deployment/NAME --replicas`, `--current-replicas` |
| `set image` | `deployment/NAME CONTAINER=IMAGE` |
| `set resources` | `deployment NAME` or `deployment/NAME`, `--limits=cpu=200m,memory=128Mi`, `--requests=...`, `-c CONTAINER` |
| `top` | answers `error: Metrics API not available`, as a cluster without metrics-server does |
| `expose` | `deployment NAME` or `pod NAME`, `--port`, `--target-port`, `--type ClusterIP\|NodePort`, `--name`, `--selector`, `--dry-run=client -o yaml` |
| `delete` | `TYPE NAME...`, `TYPE/NAME`, `-f`, `-l`, `--all`, `-A`, `--force --grace-period=0`, `--wait=false`, `--ignore-not-found` |
| `rollout` | `status` (`--timeout`, `--watch=false`, `--revision`), `history` (`--revision`; a kind without a name lists every deployment), `undo` (`--to-revision`), `restart`, `pause`, `resume` |
| `annotate` | `TYPE NAME key=value … key-`, `TYPE/NAME`, `--overwrite`; pods, deployments, replicasets and services |
| `exec` | `POD -- COMMAND ...`, `deploy/NAME -- COMMAND ...`, `-c`; non-interactive only |
| `api-resources`, `version`, `help` | |
| `helm` | `template`, `install`, `upgrade` (`--install`, `--reuse-values`), `rollback`, `uninstall`, `list` (`-A`, `--failed`), `history` (`--max`), `status`, `get values` (`--all`), `get manifest`, `show values`, `show chart`, `lint`, `version`; `--set a.b=c,d=e`, `-f FILE`, `-n`, `--wait --timeout`. See "Helm basics" below |

Kinds you can apply: Pod, Deployment, ReplicaSet, Service, Namespace, ConfigMap,
Secret, Ingress (see "Ingress" below for the controller). A ConfigMap or Secret can be used through `env[].valueFrom` and `envFrom`
(with `prefix`); a missing one, or a missing key, shows up as
`CreateContainerConfigError`, as on a real cluster, and the pod starts by itself
once it exists. Every namespace holds the ConfigMap `kube-root-ca.crt`, as on a
real cluster (its certificate is a placeholder). Inside a container, `env`,
`printenv`, `echo` and `sh -c 'echo $NAME'` show what the pod really got.

### Course images

Webernetes has no registry; images are small JavaScript programs. Besides its
own (`busybox:1.36`, `hashicorp/http-echo:1.0`, `crccheck/hello-world:1.0`,
`registry.k8s.io/e2e-test-images/agnhost:2.40`), kubectl-sim registers:

- `nginx:1.25`, `nginx:1.26`, `nginx:1.27` — serve the welcome page on port 80 and
  print nginx's start-up lines and access log, so `logs` has something real-looking
  to show. Changing the tag gives a rolling update; a tag that does not exist
  (`nginx:1.2.3`) gives `ErrImagePull` / `ImagePullBackOff`. Each tag reports
  the last release of its line (1.25.5, 1.26.3, 1.27.5), as the official images
  do. `kubectl exec` answers `nginx -v` and `cat /etc/hostname` (the pod name);
  other commands fail as a missing executable. A stopped nginx exits 0
  (`Completed`), as the real image does.
  The page on `/` is the official image's, byte for byte (615 bytes); any other path is its
  404. The access log names the caller's address and user agent.
  It serves what is in the container's `/usr/share/nginx/html`, which starts with `index.html`
  and `50x.html`: `kubectl exec web -- rm /usr/share/nginx/html/index.html` and `/` answers 403
  (`directory index of … is forbidden` in the log), `touch …/healthz` and `/healthz` answers 200
  with nothing in it. A restarted container has the image's files again. `ls DIR` and `rm FILE`
  work in `exec`. That is enough to break and mend an HTTP probe by hand.
- `busybox:1.36` — replaces Webernetes's own with a `wget` that answers like BusyBox v1.36.1
  inside a pod: `-q`, `-O FILE` / `-O-`, `-T SEC`; the name goes through the cluster DNS
  (`web`, `web.default`, `web.default.svc.cluster.local`). Three failures, three lines:
  `wget: bad address 'x'` (no such Service), `wget: can't connect to remote host (IP):
  Connection refused` (no ready pod behind the Service, or nothing listens on `targetPort`),
  `wget: download timed out` (a port the Service does not have). A name the cluster does not
  know is never fetched from the real network. `ls` and `rm` answer in BusyBox's words.
  Its first process ignores SIGTERM, as `sleep 3600` or a shell does as process 1 on a real
  node: a container the kubelet stops (a failed liveness probe, a deleted pod) lives on for the
  grace period, 30 s by default, and then ends with exit code 137.
- `polinux/stress` — the image the Kubernetes documentation uses in
  [Assign Memory Resources](https://kubernetes.io/docs/tasks/configure-pod-container/assign-memory-resource/).
  `stress --vm 1 --vm-bytes 250M` under a `100Mi` limit is killed: exit code 137,
  reason `OOMKilled`, restarts with back-off into `CrashLoopBackOff`. Under the
  limit it keeps running. The image exists for amd64 only: on an arm64 node the real
  one dies with `exec /usr/local/bin/stress: exec format error` (20 Dec 2026), so its
  behaviour here follows the documentation, not a capture.
- `ghcr.io/colinianking/stress-ng` — the tool's own image, for amd64 and arm64. Its
  entrypoint is `stress-ng`, so a pod gives only `args`. `--vm 1 --vm-bytes 250M` under a
  `100Mi` limit: `OOMKilled`, exit code 137, started and finished in the same second, then
  `CrashLoopBackOff`; under the limit it runs. `--cpu 1` under a CPU limit runs: CPU over
  its limit is slowed down, never killed. Checked on k3s v1.34.1, 20 Dec 2026.
- `busybox:1.36` with `command: ["tail", "/dev/zero"]` under a memory limit is the same
  kill with an empty log.

To add your own image, extend Webernetes's `BaseImage` and pass it in `images`.
Call `markOOMKilled(ctx)` before returning 137 if your image should look
OOM-killed.

## Not supported

- Job, CronJob, StatefulSet, DaemonSet, PersistentVolume(Claim), RBAC,
  CRDs. `apply` of one of these fails with the real
  `resource mapping not found ... ensure CRDs are installed first` error.
- Helm beyond a first chart (see "Helm basics" below), `kubectl kustomize`, `apply -k`.
- `-w/--watch` and `logs -f`: there is no stream to follow; they fail with a
  message saying to run the command again.
- Interactive `exec -it` / `run -it`, `port-forward`, `attach`, `cp`,
  `edit`, `patch`, `label`, `set env`; in `-o jsonpath`, ranges, unions and
  filters other than `[?(@.field=="value")]`; in `-o custom-columns`, anything but plain
  field paths with `[n]` (a dot inside a key is written `\.`, in both).
- Requests decide where a pod goes (below); nothing enforces CPU, and memory is enforced
  only by images that check it (`ghcr.io/colinianking/stress-ng`, `polinux/stress`,
  busybox's `tail /dev/zero`). `kubectl top` has no figures to show. No LimitRange, no
  ResourceQuota, no eviction.
- Volumes: none. `describe pod` prints an empty `Volumes:` section, and a
  ConfigMap or Secret cannot be mounted as files: they reach a container as
  environment variables only.
- `apply -f -` (a manifest on standard input).
- Updating a live Pod: kubectl-sim allows the same fields as the API server
  (container images, `activeDeadlineSeconds`, added tolerations, grace period)
  only when the pod was created with `apply`, since it compares with the
  last-applied configuration. For a pod made by `kubectl run` and then applied,
  any change goes through.

## How close is the output to real kubectl

Each format is written from the kubectl source of Kubernetes v1.34, not from
memory. Where it comes from:

| Output | Source followed |
|---|---|
| Table columns and cells (`get`, `-o wide`) | `pkg/printers/internalversion/printers.go` |
| Column alignment | Go `text/tabwriter`, ported, with kubectl's settings from `cli-runtime/pkg/printers/tabwriter.go` |
| `AGE` and every "ago" | `apimachinery/pkg/util/duration/duration.go` (`HumanDuration`), ported |
| `describe` layout, events table, `(x5 over 3m)` | `kubectl/pkg/describe/describe.go` |
| "No resources found in X namespace.", blank line between types | `kubectl/pkg/cmd/get/get.go` |
| `pod "x" deleted from default namespace` | `kubectl/pkg/cmd/delete/delete.go` |
| rollout messages | `kubectl/pkg/polymorphichelpers/rollout_status.go`, `history.go`, `rollback.go` |
| `create deployment` defaults (container named after the image) | `kubectl/pkg/cmd/create/create_deployment.go` |
| `-o yaml` | sigs.k8s.io/yaml over go-yaml v2: sorted keys, unindented lists, its quoting rules |
| API errors (`Error from server (NotFound) ...`, `Invalid value ...`) | the Status objects of the API server and `kubectl/pkg/cmd/util/helpers.go` |

Known differences:

- Times print in UTC; real kubectl uses the local zone.
- Webernetes never bumps `metadata.generation`, so `rollout status` decides from the
  ReplicaSets, and `-o yaml` shows no `generation`/`observedGeneration`.
- Webernetes writes every event once; kubectl-sim groups identical events when it
  prints them, so `count` and `(xN over T)` look like a real cluster.
- `rollout undo` is client-side, as in kubectl. The deployment controller in
  Webernetes has no rollback path, and does not need one for this.
- The `last-applied-configuration` annotation is stored, hidden from `describe`
  and `-o yaml` output.
- Node `VERSION` and a few node fields are empty; Webernetes does not model them.
- Service IPs start at `10.96.0.1` (the Service `kubernetes`) and go up by one.
- `-o json` keeps object field order close to the Go structs, not exact.

Compared with a real k3s v1.34.1 cluster on the Pods level of the course
(`test/capture-k3s.test.js` pins the real output; the remaining differences):

- No service-account token volume. A real pod has a `kube-api-access-xxxxx`
  projected volume: `describe pod` lists it under `Volumes:` and as a mount
  under the container's `Mounts:`; kubectl-sim prints `<none>` for both. This
  also shifts the column of the `Volumes:` ... `Tolerations:` block by one
  space.
- No default tolerations. A real pod gets `node.kubernetes.io/not-ready` and
  `node.kubernetes.io/unreachable` (`NoExecute`, 300 s); kubectl-sim prints
  `Tolerations: <none>`.
- `Priority: 0` and `Service Account: default` are shown by `describe pod`,
  but not stored on the pod, so `-o yaml` has no `priority`,
  `serviceAccountName`, `preemptionPolicy`, `tolerations` or `volumes`.
- Containers start in well under a second of cluster time, so right after
  `kubectl run` the pod is `Pending` / `ContainerCreating` (as on a real
  cluster) but its events already include `Pulled`, `Created` and `Started`;
  a real cluster shows only `Scheduled` at that moment. All images are
  "already present", so there is no `Pulling` / `Successfully pulled` pair
  for a tag first used by an update.
- Changing a field of a live Pod that may not change prints the first line of
  the API server's error (`spec: Forbidden: pod updates may not change fields
  other than ...`) but not the spec diff a real API server appends.
- `kind: pod` (wrong case) gives the API server's BadRequest with the upstream
  scheme path `k8s.io/apimachinery@v1.34.1/...`; k3s prints its own build
  (`v1.34.1-k3s1`). The message is the one for a create; kubectl-sim uses it
  even if an object of that name exists.
- An invalid name on `apply` prints only the RFC 1123 error. On the k3s
  capture the same file produced three bullets (also "field is immutable" and
  the pod-update error); kubectl-sim prints the single-error form a fresh
  create gives.
- `exec` of a missing command: the error lacks the exec ID that containerd
  puts after `failed to start exec`, and commands a real image has but the
  simulated one does not (`ls` in nginx, for one) fail as missing.

Compared with the same k3s v1.34.1 on the Deployments and ReplicaSets level
(`test/capture-k3s-l2.test.js`, captured 16 Dec 2026). Fixed in 0.1.2 to match it:
`create deployment`'s own "failed to create deployment: … already exists";
`scale`'s "no objects passed to scale …" and `required flag(s) "replicas" not set`;
pods that appear (`ContainerCreating`) and stop (`Terminating`) the moment
`scale` returns; a deleted Deployment's ReplicaSets removed at once and a deleted
ReplicaSet remade at once (kubectl's background propagation, which Webernetes's
collector only does on its timer); `describe rs`; the revision annotation in
`describe deployment`; v1.34's JSON form of a map in `Invalid value: {"app":"api"}`.
What still differs:

- The `pod-template-hash` (and so every ReplicaSet and pod name) is not the one a
  real cluster computes for the same template: `web-76b475fc77` here,
  `web-7f8f9d5f9d` on k3s. Real names are deterministic too; they come from an
  FNV hash of Go's dump of the template, which is not reproduced.
- Pods stop faster: right after `delete deployment` their pods are already gone
  or `Completed`; k3s still showed them `Terminating`.
- All replicas of a scale become ready together, so `rollout status` prints one
  "N of M updated replicas are available" line where k3s printed one per pod.
- Right after `create deployment`, `get deployments` already shows `UP-TO-DATE 1`;
  k3s, asked within the same second, still said 0.
- During a rolling update the new ReplicaSet's `CURRENT` runs ahead of k3s's by
  one pod at the first instant.

Compared with the same k3s v1.34.1 on the Services level (`test/capture-k3s-l3.test.js`,
captured 17 Dec 2026, 168 commands). Fixed in 0.1.3 to match it: the Service `kubernetes`
(443/TCP, no selector) and its EndpointSlice exist in every cluster; `get endpointslices` and
`describe endpointslice`, slices named `web-<five characters>`; `get endpoints` with v1.33's
deprecation warning; `describe svc` with `IP Family Policy`, `IP Families` and the traffic
policies, an empty `Endpoints:` for a Service nobody is behind; `-o yaml` of a Service with the
API server's defaults and `status.loadBalancer`; `expose` without a port, with a `--port` that is
not a number, with an unknown `--type`; the API server's refusals (ports and node ports out of
range, a node port already allocated or given to a ClusterIP Service, an unknown field, a name
that is not a DNS-1035 label), several causes as a `* ` list; `delete -f` of something already
gone; the rest of a shorthand cluster in `unknown shorthand flag: 'O' in -O-`; nginx's real
615-byte welcome page, its 404, and the caller's address and user agent in its access log.
`busybox:1.36` has its own `wget` (see Course images). What still differs:

- Addresses and ports are handed out in order: Services get `10.96.0.2`, `10.96.0.3`, …
  (k3s: random inside `10.43.0.0/16`), node ports start at `30000` (real: random in
  30000–32767). Pod addresses are `10.0.<node>.<n>`.
- Requests to a Service go to its pods in turn; kube-proxy picks at random.
- An EndpointSlice has no `endpoints.kubernetes.io/last-change-trigger-time` annotation and
  no `generation`; its age is its Service's.
- `get endpoints` prints the warning on stderr and the table on stdout, as kubectl does; which
  comes first on a terminal is not modelled.
- After `delete svc kubernetes` (or `--all`) a real API server makes the Service again within
  ten seconds; here it stays deleted.
- A Service with a named `targetPort` no container declares lists no endpoints; k3s listed
  the pod addresses without a port.
- `kubectl create service …` and `kubectl run --rm -i` are not there. Inside a busybox pod
  there is no `nslookup` and no `/etc/resolv.conf`; `env` prints the Service variables in
  another order and without `PATH`, `HOSTNAME` and `HOME`; `sh -c` runs a list of simple commands joined by `;`, `&&` and `||`, with `exit N`, but no pipes.
- `wget -T 3` to a port the Service does not have answers `download timed out` at once, not
  after three seconds; without `-T` it answers `Connection timed out` at once (134 s on k3s).

Compared with the same k3s v1.34.1 on the ConfigMaps and Secrets level
(`test/capture-k3s-l4.test.js`, two captures on 18 Dec 2026: 196 and 90 kubectl commands). The
simulator printed the same as the real cluster for 90 of the 196 before the fixes and for 155
after; for 78 of the 90 in the second run, which checked the answers that were still guesses.
Fixed in 0.1.4 to match it: `kube-root-ca.crt` in every namespace, back at once when deleted;
`describe configmap` with `Annotations` and `BinaryData`, `describe secret` with sizes in a
column and no `Events` line; `create configmap` and `create secret generic` in kubectl's own
words (`failed to create configmap: … already exists`, exactly one NAME, a key that is not a
valid key — worded differently for the two kinds — a key given twice), `--from-env-file`, a
dry-run Secret without `type`; `-o jsonpath`; JSON output with sorted keys; what a container
sees in `env` (`PATH`, `HOSTNAME`, the image's own `ENV`, the pod's variables, the Service
variables, `HOME`), an `optional` reference that is simply not set; `exec deploy/NAME` without
the "Found N pods" line; `describe` with `Environment Variables from:`; the kubelet's
`couldn't find key … in ConfigMap …`; `apply` warning about the missing last-applied annotation
on a ConfigMap or Secret made by `create`, and writing that annotation as kubectl does; the API
server's refusals — `valueFrom.configMapRef`, `envFrom[].configMapKeyRef` (unknown field), a
`configMapKeyRef` without `key`, a number or bool where a string belongs (`SIZE: 3`,
`value: true`), Secret `data` that is not base64 (`illegal base64 data at input byte 4`); a
Secret written with `stringData` is `configured` on every apply; `rollout restart` of a pod, and
with nothing after it. The second capture was for answers 0.1.3 still guessed. Five were wrong
and are now the real text: the Secret key-name message, `-o jsonpath` with no template, a bare
number in a ConfigMap (it was accepted), plain text under a Secret's `data` (accepted too), and
re-applying `stringData` (it said `unchanged`). What still differs:

- On a real node the `KUBERNETES_*` lines of `env`, and the keys of one `envFrom` source, come
  out in a different order from pod to pod (Go map order). Here: Service variables in one fixed
  order, `envFrom` keys sorted.
- `apply` prints its warning on stderr and `configured` on stdout; which comes first on a
  terminal is not modelled. The warning is printed for ConfigMaps and Secrets only; a real
  kubectl prints it for any object made by `create`, `run` or `expose` and then applied.
- `describe pod` has no service-account mount, no `kube-api-access` volume and no tolerations;
  `get pod -o yaml` lacks them too.
- `kubectl set env` and `kubectl create secret tls|docker-registry` are not there.
  `rollout status` prints fewer "Waiting…" lines than k3s.
- The image `ENV` lines are those of nginx:1.25, 1.26 and 1.27 as captured; another image has
  none.
- The kube-system ConfigMaps of a real cluster (`coredns`, `extension-apiserver-authentication`,
  …) do not exist, so `get cm -A` is shorter.

Compared with the same k3s v1.34.1 on the Probes level (`test/capture-k3s-l5.test.js`, two
captures on 19 Dec 2026: 140 and 64 kubectl commands). The simulator printed the same as the
real cluster for 59 of the 140 before the fixes and for 116 after; for 59 of the 64 in the
second run, which checked the answers that were still guesses. Fixed in 0.1.5 to match it:

- **Every HTTP probe failed.** An address without a port is port 80, but Webernetes 0.6.1
  refuses such a request unless it goes to a Service with one port, and `http://10.0.0.9:80/`
  loses its `:80` when parsed. So a probe of port 80 was always "connection refused", and so was
  a request to a pod's own address. Both work now (`src/sim.js`).
- nginx serves the files of its container (above), so a probe can be broken and mended.
- A probe is the kubelet calling: nginx logs the node's address and `kube-probe/1.34`, and the
  `Host` it was sent carries the port (`host: "10.42.0.4:80"`).
- The API server's refusals: two handlers in one probe (`may not specify more than 1 handler
  type`), none (`must specify a handler type`), `successThreshold` other than 1 on a liveness or
  startup probe, a negative number, a port of 0 or none, an exec probe without a command, and
  unknown fields (`httpget`, `periodseconds`, a probe written under `spec` instead of under the
  container). `httpGet` without a `path` is accepted.
- `describe` lists events last seen in the same second in the order they were first written
  (Pulled, Created, Started, then the probe failure), prints a probe path without a leading
  slash as the real one does, and lists every old ReplicaSet of a deployment, the empty ones
  too, oldest first.
- `get --field-selector`, and `[?(@.type=="Ready")]` in `-o jsonpath`; a map printed by
  jsonpath has its keys in alphabetical order.
- BusyBox's first process ignores SIGTERM (above): a `sleep` killed by its liveness probe comes
  back 30 s later with exit code 137, not at once with 143.

The second capture was for answers that were still guesses. Seven were wrong and are now the
real text: `httpGet` without `path` (it was refused), `rm` of a file that is not there (it said
nothing), `ls /tmp` in an empty container (it said no such directory), the order of events
filtered by `--field-selector`, the two error texts of a field selector the API server does not
know or cannot read, and wget's progress line for an empty answer. What still differs:

- Changing a probe of a running pod with `apply` is refused with the real first line
  (`Forbidden: pod updates may not change fields other than …`); a real kubectl prints a diff of
  the two pod specs after it.
- A probe is the kubelet on the pod's node calling the pod. k3s with flannel shows the node's
  bridge address (10.42.0.1) in nginx's log; here it is the node's own address (192.168.1.1).
- `timeoutSeconds` is kept and shown, but a simulated container never answers slowly, so no
  probe times out. `grpc` probes are validated and not run.
- A field selector on a field this README does not list is answered `field label not
  supported`, also for the few a real API server knows (`spec.hostNetwork`, `status.podIPs`,
  `status.nominatedNodeName`).

### Requests and limits (0.1.6)

Checked against k3s v1.34.1 on 20 Dec 2026: 146 commands, then 98 more for the answers that
were still guesses. Before the changes below the simulator printed the same as the real cluster
on 49 of the 146; after, on 92. The second run: 29 of 98 before, 57 after. Most of what still
differs is listed above and below (three nodes instead of one, no volumes, no default
tolerations, how long a rollout's steps take).

- **Every node is the machine the captures were made on**: 2 CPUs, `3987348Ki` of memory, 110
  pods, in `status.capacity` and `status.allocatable`. There are three of them; the real cluster
  had one, so the scheduler's sentence reads `0/3 nodes are available: 3 Insufficient memory`
  where the capture has `0/1 … 1 …`.
- **The scheduler counts requests.** A pod goes to a node only if the node's allocatable minus
  the requests of the pods already on it covers the pod's own (a limit without a request counts
  as the request). Among the nodes with room it takes the one with the fewest pods, as before.
  Otherwise the pod stays `Pending`, with `PodScheduled False`, reason `Unschedulable`, and one
  `FailedScheduling` event in the scheduler's words: `Insufficient cpu`, `Insufficient memory`,
  then `Preemption is not helpful for scheduling` when the request is above what a node has at
  all, or `No preemption victims found for incoming pod` when only the other pods are in the
  way. It is looked at again every second, so it starts by itself when room appears (real: 3 s
  after the pod in its way was deleted). The event is repeated every five minutes; a real
  scheduler repeats it then and whenever something in the cluster changes.
- **A pod no node has taken**: `logs` prints nothing and exits 0, `exec` answers `pod NAME does
  not have a host assigned`, `delete` removes it at once.
- **Quantities** are stored the way the API server stores them (`0.1` is `100m`, `1000m` is
  `1`, `0.5Gi` is `512Mi`, `1024Mi` is `1Gi`; `128M` and `1G` stay). A Pod's container with a
  limit and no request gets the request written in; a Deployment's template does not, only its
  pods do.
- **Refusals**, in the API server's words: a request above its limit, a negative quantity, a
  resource name that is not one (`ram`), a quantity that does not parse (`128MB`, `128 Mi`),
  `limit:` for `limits:`. `memory: 128m` (thousandths of a byte) is accepted with two warnings,
  printed before `created`.
- **`describe node`** with the real layout: Capacity, Allocatable, Non-terminated Pods with each
  pod's requests and limits as a whole percentage of allocatable, and Allocated resources, summed
  as kubectl sums them (`1114184Ki` when `Mi` and `M` are mixed, plain bytes when nothing
  divides). The test feeds it the real node's eight pods and compares with the real table.
- **`set resources`**, **`top`** (the answer of a cluster without metrics-server) and
  **`-o custom-columns=`**.
- A result of `run()` has a non-enumerable `parts`: the pieces of stdout and stderr in the order
  they were written (`[{ fd: 2, text: "Warning: …" }, { fd: 1, text: "pod/tiny created\n" }]`).

The second capture was needed for more than guesses: `polinux/stress`, the image the first one
used for the memory kill, does not start on the arm64 machine the captures run on. Of the
answers checked there, four were wrong and are now the real text or behaviour: `logs` of a
Pending pod (an error was expected; a real one prints nothing), `exec` into one, a Deployment's
template after `set resources --limits` (a stale request was kept), and the wording of `set
resources` on a Pod. What still differs:

- Between two tries of a container that is killed for memory, a real `kubectl get pod` shows
  `OOMKilled` or `CrashLoopBackOff`, whichever state the kubelet last wrote; here it is
  `CrashLoopBackOff`. `lastState.terminated.reason` is `OOMKilled` in both.
- The real stress-ng log has two more lines, written by the worker, with figures of the machine
  (`vm: using 250MB per stressor instance (total 250MB of 260.07MB available memory)`); only the
  two lines of process 1 are printed here.
- `logs --previous` of `tail /dev/zero` printed `unable to retrieve container logs for
  containerd://…` on the real cluster; here it prints nothing. (An empty log alone does not
  cause it: a `sleep` killed a minute after it started gave an empty answer on 19 Dec.)
- A pod with `memory: 128m` never starts on a real node (`ContainerCreating`, `FailedMount …
  no space left on device`: its volumes get the limit as their size). Here it runs; only the
  two warnings at `apply` are real.
- An image without a tag is pulled again on every start, and the simulator's `Pulled` event then
  reads `Successfully pulled image "…" in 0ms (0ms including waiting). Image size: 0 bytes.`
  A real node prints seconds and the image's size (`in 8.554s … Image size: 54541967 bytes`).
  Give the container `imagePullPolicy: IfNotPresent` or a tag, and the event is the real
  `Container image "…" already present on machine`.
- System pods here ask for nothing; on k3s, coredns asks for `100m` and `70Mi`. A simulated
  node's Labels, System Info and start-up events are empty.
- Changing requests or limits of a running pod is refused with the real first line; the diff a
  real kubectl prints after it is not.

### Rollout and rollback (0.1.7)

Checked against k3s v1.34.1 on 21 Dec 2026: 239 commands, then 126 more for the lessons as they
are taught and for the answers that were still guesses. Before the changes below the simulator
printed the same as the real cluster on 123 of the 239; after, on 200. The second run: 98 of 126
before, 107 after; eight of the 32 guesses in it were wrong. What still differs is nearly all
`rollout status` (below) and the order of ReplicaSets in a list.

- **`kubectl annotate`**, with the real answers: an annotation that is there with another value
  is refused without `--overwrite` (several are named in the order of their keys), the same
  value again is accepted, `key-` says `annotated` whether or not the key was there, and
  `kubernetes.io/change-cause` is replaced without `--overwrite`, as kubectl allows for that one.
- **CHANGE-CAUSE in `rollout history`.** A Deployment's annotations are copied onto the
  ReplicaSet of its current template, so a note written after a rollout shows on that revision,
  and a new revision carries the note as it stood, right or wrong. Removing the note from the
  Deployment does not remove it from the ReplicaSet. `--revision=N` prints it under
  `Annotations:`, as it prints `kubectl.kubernetes.io/restartedAt` after a restart.
- **The revision is on the Deployment too** (`deployment.kubernetes.io/revision`) in
  `-o yaml|json|jsonpath|custom-columns` and in `describe`. Webernetes writes it onto the
  ReplicaSets only.
- **`rollout pause` and `rollout resume`**: the template of a paused Deployment can change and
  no ReplicaSet is made for it (`UP-TO-DATE 0`, `Progressing Unknown DeploymentPaused`,
  `NewReplicaSet: <none>`); `rollout status` waits with `0 out of N new replicas have been
  updated...`; scaling still works; `undo` and `restart` are refused with the real words; after
  `resume` everything changed meanwhile is one revision.
- **Each `rollout` subcommand has its own flags.** `rollout undo --revision=2` was accepted
  and rolled back; a real kubectl says `unknown flag: --revision`. `rollout status --revision=N`
  for another revision than the running one is the real error. `--to-revision=-1` is looked up
  and not found (it used to mean "the previous one"). `kubectl rollout` alone prints its help.
- **A strategy the API server refuses**: both figures 0, a word for a figure, more than 100%, a
  negative figure, a `type` that does not exist, `rollingUpdate` beside `type: Recreate`, and a
  figure one level too high (`strategy.maxSurge`, an unknown field). All were accepted before.
  After `type: Recreate` the stored strategy is `{"type":"Recreate"}`, without the figures the
  API server had filled in.
- **A progress deadline that is over is forgotten by an undo.** `rollout status` right after the
  undo of a timed-out rollout said `exceeded its progress deadline`; a real one says
  `successfully rolled out`, because the verdict was about the other ReplicaSet.
- **`rollout history` right after `rollout undo` or `rollout resume`** has the new numbers. The
  controller needs turns of the event loop for that, not time; with nothing between the two
  commands the list was the old one.
- **Events of one kind are combined after the ninth**, as client-go does: a Deployment's tenth
  different `ScalingReplicaSet` message and all later ones are one line, `(combined from similar
  events): <the newest>`, with a count. That is the second rollout of three pods. (The real
  aggregator drops a random message from its list of nine when it is full; here the first nine
  stay, so a repeated old message is never combined.)
- **`kubectl delete deployment` could wait for ever** when the deployment was deleted in the
  second its pods were made: the garbage collector and kubectl delete the same pod, one of them
  waits on a lock, and that wait runs on the cluster's clock, which nothing moved. A call that
  has not answered after sixty turns of the event loop now gets the clock nudged, 50 ms at a time.

Still different:

- `rollout status` prints each line once. A real kubectl prints a line again whenever the
  Deployment's status is written, so the same "2 out of 4 new replicas have been updated..."
  appears three to seven times in a capture. After `set image` it can start with `Waiting for
  deployment spec update to be observed...`, which the captures never show.
- `apply` of a strategy with an unknown field over a deployment that exists: a real kubectl
  prints `The request is invalid: patch: Invalid value: "map[…]"` with the whole object in it;
  here it is the message of a create (`strict decoding error: unknown field
  "spec.strategy.maxSurge"`), which is what a new deployment gets on the real cluster too.
- A `type` that does not exist together with `rollingUpdate` figures: the real message shows the
  figures merged with the live object's (`"MaxUnavailable":"25%"`), here only those of the file.
- `rollout status pod/x` and `rollout undo pod/x` name the kind in lower case; only the history
  viewer's capital (`"Pod"`) was captured.
- During a Recreate rollout, a `get pods` in the first second shows the old pods `Terminating`
  or `Completed`; the real cluster already showed the four new ones `ContainerCreating`.
- The `last-applied-configuration` annotation holds the object with the API server's defaults
  filled in; a real kubectl stores the file as it was given, with an empty `annotations` map.
- A paused deployment whose image is set back to one that an old ReplicaSet runs was not
  captured; here that ReplicaSet takes the next revision number at once, as the controller's
  code does.

### Ingress (0.1.8)

Checked against k3s v1.34.1 with the ingress controller k3s ships, traefik 3.5.1, on 22 Dec 2026,
in three runs. The first, 269 commands: the simulator had no Ingress at all and printed the same
as the real cluster on 26 of them; now on 216. Of the 53 that still differ, 22 need an `httpd`
image (not one of the course images), 12 are the cluster's own (kube-system's pods, `version`,
`get nodes -o wide`, node events), and the rest are listed at the end of this section. The
second, 150 commands, the lessons of the course as they are taught: 129 equal. The third, 105
commands, asked one question the second had raised — which rule wins when two match — and how
soon a change reaches the controller: 94 equal, and the 11 are the answer (below).

```js
const sim = await createSimulation({ ingress: true, nodes: 1 });
```

`ingress: true` gives the cluster what k3s starts by itself: the Deployment `traefik` and its
Service in `kube-system` (ports 80 and 443, shown as the LoadBalancer it is on k3s, with the
nodes' addresses as its external IP), and the IngressClass `traefik`, marked as the default
class. Without the option the cluster is the one the earlier levels were captured on, started
with traefik disabled: the kind is there and nobody serves it (no class is filled in, no address
is written). That second case was not captured.

- **The kind.** `apply`, `create -f`, `get` (`-o wide|yaml|json|name|jsonpath|custom-columns`),
  `describe`, `delete`. The table is kubectl's: up to three hosts, then ` + 1 more...`; `*` for
  no host; PORTS `80`, or `80, 443` with a `tls` section. `describe` lists the pods behind each
  Service, `()` for a Service without a ready pod, and `(<error: services "x" not found>)`.
  A port the Service does not have still lists the Service's pods, as the real one did.
  An Ingress is not part of `get all`.
- **The default class is filled in.** An Ingress written without `ingressClassName`, in a file
  or by `create ingress`, comes back with `ingressClassName: traefik`.
- **ADDRESS** is the node's address for an Ingress of traefik's class with at least one rule,
  and is there in the first `get`. An Ingress of a class nobody serves keeps an empty status;
  so does one with only a default backend.
- **`kubectl create ingress`**, with the nine forms of the object it writes (`/*` is `Prefix`
  of `/`, `/api*` is `Prefix` of `/api`, no star is `Exact`; `,tls=secret`; a port by name;
  no host; several rules), kubectl's own refusals of a rule, and the API server's refusals in
  kubectl's wrapping (`error: failed to create ingress: Ingress.networking.k8s.io "bad" is
  invalid: …`). It takes its own flags only: `--rules` and `--image` are unknown flags.
- **What the API server refuses in a file**, in its words: no `pathType`, a `pathType` it does
  not know, a path that is not absolute, no backend, no port, a port by name and number at once,
  a port out of range, a host with a scheme, a port or capitals, a host that is an IP address, a
  Service name with capitals, neither `rules` nor `defaultBackend`, the v1beta1 fields
  `serviceName` and `servicePort`, a port number written as a string, `port: 80`; and the three
  API versions that no longer exist.
- **Requests through the controller.** From a busybox pod, `wget --header 'Host: shop.example'
  http://traefik.kube-system` (busybox's `--header` is new here) or the node's address. No rule
  for the host and path: 404. The Service or its port is not there: 404 (traefik makes no route
  for such a rule). No ready pod: 503. A host name is compared without its case and without a
  port. `Exact` is the whole path with the query left out, and the path reaches the pod
  unchanged: `/api` arrives as `/api`.
- **Which rule wins when two match.** traefik writes a rule for every path — ``PathPrefix(`/api`)``
  for a Prefix, ``Path(`/healthz`)`` for an Exact — and tries the longer rule first. So `/api`
  comes before `/`; an Exact path of eight characters or more comes before the Prefix `/`
  (`/healthz`: six fresh starts on the real cluster, six times the Exact Service); and a Prefix
  `/api` comes before an Exact `/api`, which is not what the Ingress API says. The simulator
  orders its routes by the same lengths.
- **nginx's log** shows traefik's address as the client and the caller's in the last field
  (`X-Forwarded-For`), the query string of the request, and the two errors of a file in the way
  (`"…/api/index.html" is not found (20: Not a directory)`). A directory that does not exist is
  a 404, not a 403: only `/` without its `index.html` is "forbidden".
- `kubectl exec POD -- sh -c 'echo text > /usr/share/nginx/html/FILE'` writes the file (one
  redirect; no pipes).
- `kubectl -n NAMESPACE get …`: a namespace written before the command.
- A flag without its value ends with `See 'kubectl … --help' for usage.`, as an unknown flag
  does. `kubectl apply web.yaml`, the `-f` forgotten, is `error: Unexpected args: [web.yaml]`.
  `kubectl scale` of a kind that cannot be scaled (an Ingress, a Pod, a Service) is the API
  server's `Error from server (NotFound): the server could not find the requested resource`.

Different from a real cluster, or not captured:

- **A tie is a coin toss on a real traefik.** An Exact path of seven characters, `/status`,
  writes a rule exactly as long as that of the Prefix `/`. With those two paths on one host the
  real cluster sent `/status` to the Exact Service in the first run, to the Service of `/` in
  the second, and in the third, after each of six fresh starts of the same Ingress: twice to the
  Exact one, four times to the other. Here a tie always goes to the Exact path. Do not build on
  it; give the Exact path eight characters or more, or make it a Prefix.
- A real traefik takes up a change within a second or two: a request in the same second as
  `create ingress` was still a 404, and one right after `delete ingress` was once still served.
  Here a change counts at once.
- `kubectl rollout restart` of a Deployment at 0 pods followed in the same moment by `kubectl
  scale --replicas=1` leaves it at 0 pods here; with a few seconds between the two, or on a real
  cluster, the pod starts. (Found by the second run; it is in Webernetes's deployment
  controller, not looked into further.)
- traefik's `Prefix` is a prefix of the text: `/apix` went to the Service of `/api`. The
  Ingress API says a prefix is matched element by element; another controller would send
  `/apix` elsewhere. The simulator follows the capture.
- Two Ingresses with the same host and path: the real cluster served `shop` and not `twin`.
  Here they are taken by namespace and name, which agrees with that one case.
- One node in the capture. With several nodes k3s lists every node's address, and kubectl cuts
  a list longer than 16 characters unless `-o wide`; that is coded and was not captured. The
  course runs this level on one node.
- traefik's Service prints `TargetPort: 8000/TCP` where k3s prints the port's name (`web/TCP`),
  has no events, and its pod logs nothing (the real one logs every rule it cannot route).
  kube-system has no `svclb-traefik` and no `helm-install` pods.
- No TLS: a `tls` section changes PORTS and `describe` only; port 443 answers as port 80.
- `wget -S` prints no headers, and `wget -O-` without `-q` prints its "Connecting to" line
  after the page instead of before it.
- `kubectl logs -l`, `kubectl create service`, `-o jsonpath='{range …}'` are not there.

### Helm basics (0.1.9)
`helm` runs on the same cluster and the same files as kubectl: a line starting with `helm`
(`sim.run("helm install shop ./shop")`). Checked against helm v4.3.3 with k3s v1.34.1 on 25 Dec
2026, in two runs: a first chart of four files, every command a first lesson needs (116 steps),
then the answers the lessons guessed (68 steps). The first working version of this helm printed
the same as the real cluster on 54 of the first run's 104 commands; after the fixes, 98 of 104,
and 55 of the second run's 59.
The answers are pinned in `test/capture-k3s-l9.real.js`.
- **Templates** are a part of Go's text/template (`src/gotemplate.js`): text and actions,
  `{{-` and `-}}`, comments, fields (`.Values.a.b`, `.Release.Name`, `.Release.Namespace`,
  `.Chart.Name`, `.Chart.Version`, `.Chart.AppVersion`), literals, pipelines, parentheses,
  `if`/`else if`/`else`, `with`, and the functions `quote`, `squote`, `default`, `upper`,
  `lower`, `trim`, `toString`, `not`, `and`, `or`, `eq`, `ne`. A missing value prints nothing;
  a value from values.yaml is a float64 and prints as Go prints one (`1e+06`); a value given
  with `--set` is an int64 unless it starts with 0 (`007` stays a string). A missing brace is
  the real parse error, with file and line. Not there: `range`, `define`, `include`,
  `template`, variables, `toYaml`, `nindent`, `required`, `tpl`.
- **Releases** are Secrets, as Helm keeps them: `sh.helm.release.v1.NAME.vN`, type
  `helm.sh/release.v1`, with the labels `modifiedAt`, `name`, `owner`, `status`, `version`.
  The data is the simulator's own JSON, not Helm's gzip. Helm labels each object
  `app.kubernetes.io/managed-by: Helm` and annotates it with the release's name and namespace.
- **Values**: an upgrade takes only the values given to it; `--reuse-values` starts from the
  last revision's. `helm get values` prints `null` when none were given.
- **Server-side apply.** Helm 4 applies server-side. After `kubectl scale`, kubectl owns
  `.spec.replicas`: an upgrade or rollback that sets another number fails with the real
  conflict message and leaves a failed revision; the same number goes through. Only `scale`
  is followed; `kubectl set image` and `edit` do not take ownership here.
- **Type errors** the API server's server-side apply reports are there for two cases, the ones
  captured: `replicas` that is not a number, and an env `value` that is a boolean (an unquoted
  `true` or `yes`).
- **`--wait`** waits on the cluster's clock until every Deployment of the release is available,
  and fails with the real two-line message after `--timeout`.
- `helm list` shows failed releases with the rest, as Helm 4 does; `-a` and `--all` are refused,
  as they are there.
- Times: the cluster's clock counts milliseconds, so the last six of the nine digits of
  `helm list`'s UPDATED are made up (the same for the same moment).
- Known differences: Helm 4 prints the groups under `status`'s RESOURCES in the order of a Go
  map, which changes between runs; here it is always Deployment, its pods, then the rest. A
  description over two lines is cut the way the one captured case was. Not captured, written
  from Helm's source: the message for a chart folder without Chart.yaml, an upgrade whose chart
  path does not exist, and a rollback that fails.
- Not there: repositories, `helm create`, `package`, `pull`, dependencies, hooks, `helm test`,
  NOTES.txt, `--dry-run`, `--generate-name`, `--atomic`, `--create-namespace`, `--set-string`,
  `--set` lists (`{a,b}`), values.schema.json.

### CrashLoopBackOff and OOMKilled (0.1.10)
Checked against k3s v1.34.1 on 26 Dec 2026: one run of 114 steps (93 commands) for the final level
of a Kubernetes course: a program that exits 1, one that exits 0 under `restartPolicy: Always`, a
memory kill, one-off pods with `--restart=Never`, events, and a rollout stuck on a crashing version.
`test/capture-k3s-l10.test.js` replays it; 61 answers are the same, 32 differ for the reasons listed
in its KNOWN table. Fixed in this version, each found by that run:
- `sh -c 'echo starting; echo DATABASE_URL is not set; exit 1'`: the line was echoed whole and the
  container ended 0, Completed. Command lists (`;`, `&&`, `||`) and `exit N` now run, so it ends
  Error, exit code 1, and its two lines are the log under `--previous`.
- An HTTP probe that cannot connect reads `Get "http://10.42.0.9:8080/": dial tcp …: connect:
  connection refused`, as Go's client writes it (the `Get "…":` part was missing).
- A waiting container's message says `back-off 40s restarting failed container=…`, not `40000ms`.
- `kubectl apply` of a file already applied compares it with the live pod template too: after a
  `rollout undo` the same file is `configured` and rolls out again (it was `unchanged`).
- `kubectl events` was not there.
- An unknown command no longer prints an empty "Did you mean this?".

Still different: after a kill by a liveness probe the simulator writes a BackOff event; in the
captured run the real kubelet restarted nginx without one. A real node also lists its own events.
A real scheduler's Scheduled event has no lastTimestamp, so `--sort-by=.lastTimestamp` puts those
first. `kubectl logs -l SELECTOR` is not there. The real runtime had already dropped the log of the
OOM-killed container (`unable to retrieve container logs`); here stress-ng's first lines remain.

### Compatibility layer

Webernetes does not set a reason on terminated containers, has no ConfigMaps or
Secrets for env, and has no logs API. kubectl-sim fills those gaps from the
outside (`src/sim.js`): it wraps each node's runtime to report `Error`,
`Completed` or `OOMKilled`, wraps the kubelet's env builder to resolve ConfigMap
and Secret references, records container output for `logs`, and gives an address
without a port the port 80 (see the Probes level above; since 0.1.8 for a Service with
several ports too). Three of these
touch non-public parts of Webernetes, which is why the version is pinned.
`FEASIBILITY.md` has the full evidence and the scripts that produced it.

## Tests

```sh
npm test
```

`node:test`, no other test framework. The tests drive the simulated clock, so the
whole suite takes a few seconds.

## Licences and credits

kubectl-sim is MIT (see `LICENSE`).

It runs on [Webernetes](https://github.com/ngrok/webernetes) by ngrok, Apache-2.0,
which is itself derived from Kubernetes (Copyright The Kubernetes Authors).
Neither kubectl-sim nor Webernetes is affiliated with the Kubernetes project or
the CNCF. `src/duration.js` is a translation of Kubernetes's `duration.go`
(Apache-2.0) and `src/tabwriter.js` of Go's `text/tabwriter` (BSD-3-Clause); see
`NOTICE`. If you serve the browser bundle, it contains Webernetes, so serve its
licence and NOTICE with it (`npm run build:browser` puts them in `dist/`).
