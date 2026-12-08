# Feasibility: kubectl on top of Webernetes

Checked against `@ngrok/webernetes@0.6.1` (pinned exactly in `package.json`),
by reading the shipped TypeScript under `node_modules/@ngrok/webernetes/src/`
and by running two probe scripts:

- `scripts/feasibility-probe.mjs` — Deployment, rolling update, CrashLoopBackOff, events, logs
- `scripts/probe2.mjs` — bad image tag, OOMKilled through our layer, liveness probe, cascade delete

Both run with `node scripts/<name>.mjs` on Node 26.

## Verdict

**Viable for the Kubernetes course, with a thin compatibility layer of our own.**
The controllers, kubelet, probes and CrashLoopBackOff are faithful ports of the
upstream Go code, and they behave like a real cluster. What is missing (OOMKilled,
ConfigMap/Secret, Ingress, a public logs API, Helm) is either addable in our layer
in a few dozen lines each, or outside what a first course needs.

## What exists

| Question | Answer | Evidence |
|---|---|---|
| Kinds | Pod, Deployment, ReplicaSet, Service (ClusterIP, NodePort), Namespace, Node, Event, EndpointSlice. **No** ConfigMap, Secret, Ingress, Job, StatefulSet, DaemonSet. | `src/cluster/apply.ts` (`ClusterApplyResource` union); `src/client/gen/apis/impls/CoreV1Api.ts` has no ConfigMap/Secret methods; `src/cluster/storage/` has one store per kind listed |
| Deployment → ReplicaSet → Pods | Yes, the upstream controller ported. Revisions annotated (`deployment.kubernetes.io/revision`). | probe: `replicasets: [ 'web-56cf9597d8 rev=1 ready=3' ]` |
| Rolling update | Yes (RollingUpdate and Recreate). | probe: after changing the template, `web-56cf9597d8 rev=1 spec=0`, `web-7c4c96d6b6 rev=2 spec=3 ready=3`, condition `NewReplicaSetAvailable` |
| Rollback | **Not in the controller** (`deployment-controller.ts:510` "upstream does rollback stuff here, I've opted to cut it"). That is fine: real `kubectl rollout undo` is client-side (copies the old ReplicaSet template into the Deployment, `kubectl/pkg/polymorphichelpers/rollback.go`). We do the same. | |
| Cascade delete | Yes, garbage collector follows ownerReferences. | probe2: `after delete: pods 0 rs 0` |
| Probes | liveness, readiness, startup; httpGet, tcpSocket, exec. No gRPC. | `src/cluster/kubelet/prober/`; probe2 events: `Unhealthy … Liveness probe failed`, `Killing … failed liveness probe, will be restarted` |
| Restarts, CrashLoopBackOff | Yes, upstream back-off: 10 s initial, doubling, 300 s cap, configurable. | `kubelet.ts:147-152`; probe: `restartCount 5`, waiting `CrashLoopBackOff`, `back-off 160000ms` |
| Exit codes | Yes, `lastState.terminated.exitCode`. **But the runtime never sets `reason`** (real containerd says `Error`/`Completed`/`OOMKilled`), so kubectl would print `ExitCode:3` where a real cluster prints `Error`. | `src/cluster/cri/runtime.ts` `ContainerInstance.status()` has no `reason`; the kubelet copies it through when present (`kuberuntime-manager.ts:1002`, `kubelet.ts:2423`) |
| Image pull errors | Yes: `ErrImagePull`, `ImagePullBackOff`, events "Failed to pull image …: not found". | probe2 output for `nginx:1.2.3` |
| Resources | `resources.requests/limits` are stored on the Pod spec and nothing reads them. No scheduler fit, no cgroups. | README "What's not supported yet: Resources"; probe: `limits kept: {"limits":{"memory":"64Mi"}}` |
| **OOMKilled** | **Not modelled upstream.** Added in our layer: an image (`polinux/stress`, as in the Kubernetes docs' memory exercise) compares what it allocates with `limits.memory` and exits 137; we wrap each node's `runtime.containerStatus` to report `reason: OOMKilled`. The kubelet then shows `Last State: Terminated, Reason: OOMKilled, Exit Code: 137` and CrashLoopBackOff on its own. | probe2: `hog … CrashLoopBackOff … last: {"terminated":{"exitCode":137,"reason":"OOMKilled"…}} restarts 2` |
| Upstream alternative for OOM | A small PR: let `ContainerInstance.status()` carry `reason`, and add `ProcessContext.oomKill()`. Our layer keeps working without it. | |
| Events | Fired by kubelet, scheduler, controllers (`Scheduled`, `Pulled`, `Created`, `Started`, `BackOff`, `Killing`, `Unhealthy`, `ScalingReplicaSet`, `SuccessfulCreate`…). **Not aggregated** (count is always 1), so we aggregate identical events at print time, as the real EventCorrelator would. | probe: `event reasons: {"Pulled":12,"Created":12,"BackOff":10,…}` |
| Logs | Each process keeps `stdout`/`stderr` in memory; there is **no public logs API**. The last dead container of a pod is kept (`maxPerPodContainerCount: 1`), so `--previous` is possible. We read `server.runtime.containers` (a TypeScript-private field, plain JS property) — works, but may break on an upstream refactor. | probe: `crashy container instances kept: 1 … "boot at 5\n"` |
| Pod status, phase, conditions | Full: phase, conditions, podIP, hostIP, startTime, containerStatuses with state/lastState/restartCount/ready. | probe output |
| ConfigMap, Secret env | Not supported (`kubelet.ts`: "Upstream maps ConfigMap and Secret env references here but we don't support that yet"). We store ConfigMaps/Secrets in our layer and wrap each kubelet's public `makeEnvironmentVariables` to resolve `configMapKeyRef`, `secretKeyRef`, `envFrom`. | |
| Node | Runs on Node (tests above). Browser: the published `dist/` is plain ESM whose only bare imports are `buffer` and `events` (npm packages, CommonJS), so it needs one bundling step. esbuild does it in ~60 ms. | `grep -rhoE 'from "[^./][^"]*"' dist` → only `buffer`, `events` |
| Bundle size | Webernetes alone, esbuild `--minify`: **516 KB, 143 KB gzip**. The package unpacked is 4 MB because it ships `src/` and `.d.ts`. | |
| Determinism and time | Good. `new Cluster({ seed })` makes IDs, names and IPs repeatable. All timers go through `cluster.clock`; `cluster.pause()` freezes time and `cluster.clock.step(ms)` fast-forwards. 185 simulated seconds (init + rollout + 5 crash restarts) took **480 ms** of wall time. Between steps, native promises have to settle (`setImmediate`), which our `advance()` helper does. | probe: `simulated elapsed s: 185 wall ms: 480` |
| Images | No real images. Built in: `busybox:1.36`, `hashicorp/http-echo:1.0`, `crccheck/hello-world:1.0`, `registry.k8s.io/e2e-test-images/agnhost:2.40`, `pause`. A course needs `nginx`; we register small `nginx` and `polinux/stress` images. | `src/cluster/cluster.ts` constructor |

## Licence obligations

Webernetes is Apache-2.0 and ships a `NOTICE` ("Portions … derived from Kubernetes,
Copyright The Kubernetes Authors"; not affiliated with the Kubernetes project or
CNCF). We do not copy its code, only depend on it, so our package can be MIT.
When a browser bundle that contains Webernetes is distributed (the example page),
the Apache-2.0 licence text and the NOTICE must travel with it: the build script
writes both next to the bundle, and the README credits Webernetes and Kubernetes.
Our output formats re-implement behaviour described by the Apache-2.0 kubectl
source, and the README links the files each format follows. Two small pieces are
translations rather than re-implementations: `src/duration.js` (kubectl's
`HumanDuration`, Apache-2.0) and `src/tabwriter.js` (Go's `text/tabwriter`,
BSD-3-Clause). Both are compatible with MIT; their notices are in `NOTICE`.

The whole library bundled for the browser (`npm run build:browser`, esbuild,
minified) is **617 KB, 175 KB gzip**, of which Webernetes is 516 KB / 143 KB.

## Risks

- "Very experimental", API may change: the dependency is pinned to an exact version.
- Two private touch points (`server.runtime.containers` for logs, wrapping
  `runtime.containerStatus` and `kubelet.makeEnvironmentVariables`) — isolated in
  `src/sim.js`, covered by tests, so an upgrade that breaks them fails loudly.
- Time: with the clock paused nothing moves unless the page calls `advance()`;
  with it running, the cluster runs in real time. The demo runs it in real time.
