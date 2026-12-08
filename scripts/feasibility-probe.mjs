// Probe what @ngrok/webernetes models. Run: node scripts/feasibility-probe.mjs
import { Cluster, BaseImage } from "@ngrok/webernetes";

const settle = () => new Promise((r) => setImmediate(r));
async function advance(cluster, ms, stepMs = 100) {
  for (let t = 0; t < ms; t += stepMs) {
    cluster.clock.step(stepMs);
    for (let i = 0; i < 5; i++) await settle();
  }
}

class Crasher extends BaseImage {
  static imageName = "probe/crasher";
  static imageVersion = "1.0";
  defaultCommand = ["crash"];
  async exec(ctx, argv) {
    if (argv[0] !== "crash") return super.exec(ctx, argv);
    ctx.writeStdout(`boot at ${ctx.container.restartCount}\n`);
    ctx.writeStderr("fatal: config missing\n");
    return 3;
  }
}

const t0 = Date.now();
const cluster = new Cluster({ seed: 42 });
cluster.registerImage(Crasher);
cluster.pause();
const initP = cluster.init();
while (!(await Promise.race([initP.then(() => true), settle().then(() => false)]))) cluster.clock.step(50);
console.log("init ok, wall ms:", Date.now() - t0);

await cluster.apply([{
  apiVersion: "apps/v1", kind: "Deployment",
  metadata: { name: "web", labels: { app: "web" } },
  spec: { replicas: 3, selector: { matchLabels: { app: "web" } },
    template: { metadata: { labels: { app: "web" } },
      spec: { containers: [{ name: "web", image: "hashicorp/http-echo:1.0", args: ["-text=v1"],
        resources: { limits: { memory: "64Mi" } } }] } } },
}]);
await cluster.apply([{ apiVersion: "v1", kind: "Pod", metadata: { name: "crashy" },
  spec: { containers: [{ name: "app", image: "probe/crasher:1.0" }] } }]);
await advance(cluster, 5000);

const rs = await cluster.api.appsv1.listNamespacedReplicaSet({ namespace: "default" });
console.log("replicasets:", rs.items.map((r) => `${r.metadata.name} rev=${r.metadata.annotations?.["deployment.kubernetes.io/revision"]} ready=${r.status?.readyReplicas}`));
const pods = await cluster.api.corev1.listNamespacedPod({ namespace: "default" });
for (const p of pods.items) console.log("pod", p.metadata.name, p.status?.phase, p.spec?.nodeName, p.status?.podIP, JSON.stringify(p.status?.containerStatuses?.[0]?.state), "restarts", p.status?.containerStatuses?.[0]?.restartCount, "limits kept:", JSON.stringify(p.spec.containers[0].resources ?? null));

// rolling update
const d = await cluster.api.appsv1.readNamespacedDeployment({ namespace: "default", name: "web" });
d.spec.template.spec.containers[0].args = ["-text=v2"];
await cluster.api.appsv1.replaceNamespacedDeployment({ namespace: "default", name: "web", body: d });
await advance(cluster, 60000, 250);
const rs2 = await cluster.api.appsv1.listNamespacedReplicaSet({ namespace: "default" });
console.log("after update:", rs2.items.map((r) => `${r.metadata.name} rev=${r.metadata.annotations?.["deployment.kubernetes.io/revision"]} spec=${r.spec.replicas} ready=${r.status?.readyReplicas ?? 0}`));
const d2 = await cluster.api.appsv1.readNamespacedDeployment({ namespace: "default", name: "web" });
console.log("deploy status:", JSON.stringify(d2.status));

// crash loop over simulated minutes
await advance(cluster, 120000, 500);
const c = await cluster.api.corev1.readNamespacedPod({ namespace: "default", name: "crashy" });
console.log("crashy:", JSON.stringify(c.status.containerStatuses[0], null, 0));

// logs via runtime internals
const server = cluster.servers.find((s) => s.name === c.spec.nodeName);
const containers = [...server.runtime.containers.values()].filter((x) => x.sandbox.config?.metadata?.name === "crashy" || x.config.labels?.["io.kubernetes.pod.name"] === "crashy");
console.log("crashy container instances kept:", containers.length, containers.map((x) => [x.restartCount, x.status().state, x.status().exitCode, x.status().reason, JSON.stringify(x.mainProcess?.stdout)]));

const ev = await cluster.api.corev1.listNamespacedEvent({ namespace: "default" });
const reasons = {};
for (const e of ev.items) reasons[e.reason] = (reasons[e.reason] ?? 0) + 1;
console.log("event reasons:", JSON.stringify(reasons));
console.log("sample event:", JSON.stringify(ev.items.find((e) => e.reason === "BackOff")));

console.log("simulated elapsed s:", Math.round((cluster.clock.nowMs() - t0) / 1000), "wall ms:", Date.now() - t0);
await cluster.close();
