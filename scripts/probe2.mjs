import { Cluster, BaseImage } from "@ngrok/webernetes";
const settle = () => new Promise((r) => setImmediate(r));
async function advance(c, ms, step = 100) { for (let t = 0; t < ms; t += step) { c.clock.step(step); for (let i = 0; i < 5; i++) await settle(); } }
const oomIds = new Set();
class Hog extends BaseImage {
  static imageName = "probe/hog"; static imageVersion = "1.0"; defaultCommand = ["hog"];
  async exec(ctx, argv) { if (argv[0] !== "hog") return super.exec(ctx, argv);
    ctx.writeStdout("allocating\n"); await ctx.sleep(2000); oomIds.add(ctx.container.id); return 137; }
}
const cluster = new Cluster({ seed: 1 }); cluster.registerImage(Hog); cluster.pause();
const p = cluster.init(); let done = false; p.then(() => done = true); while (!done) { cluster.clock.step(50); await settle(); }
for (const srv of cluster.servers) { const rt = srv.runtime; const orig = rt.containerStatus.bind(rt);
  rt.containerStatus = async (...a) => { const [r, e] = await orig(...a); const s = r?.status; if (s && s.state === "Exited" && s.reason === undefined) s.reason = oomIds.has(s.id) ? "OOMKilled" : (s.exitCode === 0 ? "Completed" : "Error"); return [r, e]; }; }
await cluster.apply([
  { apiVersion: "v1", kind: "Pod", metadata: { name: "typo" }, spec: { containers: [{ name: "c", image: "nginx:1.2.3" }] } },
  { apiVersion: "v1", kind: "Pod", metadata: { name: "hog" }, spec: { containers: [{ name: "c", image: "probe/hog:1.0" }] } },
  { apiVersion: "v1", kind: "Pod", metadata: { name: "live" }, spec: { containers: [{ name: "c", image: "registry.k8s.io/e2e-test-images/agnhost:2.40", args: ["liveness"],
     livenessProbe: { httpGet: { path: "/healthz", port: 8080 }, initialDelaySeconds: 1, periodSeconds: 3 } }] } },
  { apiVersion: "v1", kind: "Pod", metadata: { name: "done" }, spec: { restartPolicy: "Never", containers: [{ name: "c", image: "busybox:1.36", command: ["sh", "-c", "printenv HOSTNAME"] }] } },
]);
await advance(cluster, 40000, 200);
for (const n of ["typo", "hog", "live", "done"]) { const x = await cluster.api.corev1.readNamespacedPod({ namespace: "default", name: n });
  console.log(n, x.status.phase, JSON.stringify(x.status.containerStatuses?.[0]?.state), "last:", JSON.stringify(x.status.containerStatuses?.[0]?.lastState), "restarts", x.status.containerStatuses?.[0]?.restartCount); }
const ev = await cluster.api.corev1.listNamespacedEvent({ namespace: "default" });
for (const e of ev.items.filter((e) => ["typo", "live"].includes(e.involvedObject.name))) console.log("ev", e.involvedObject.name, e.type, e.reason, e.count, e.message);
// cascade delete
await cluster.apply([{ apiVersion: "apps/v1", kind: "Deployment", metadata: { name: "d" }, spec: { replicas: 2, selector: { matchLabels: { app: "d" } }, template: { metadata: { labels: { app: "d" } }, spec: { containers: [{ name: "c", image: "hashicorp/http-echo:1.0" }] } } } }]);
await advance(cluster, 3000);
await cluster.api.appsv1.deleteNamespacedDeployment({ namespace: "default", name: "d" });
await advance(cluster, 40000, 200);
const left = await cluster.api.corev1.listNamespacedPod({ namespace: "default", labelSelector: "app=d" });
const rs = await cluster.api.appsv1.listNamespacedReplicaSet({ namespace: "default" });
console.log("after delete: pods", left.items.length, "rs", rs.items.length);
const ns = await cluster.api.corev1.listNamespace({}); console.log("ns", ns.items.map((n) => n.metadata.name + ":" + n.status?.phase));
const nodes = await cluster.api.corev1.listNode({}); console.log("node", JSON.stringify(nodes.items[0].status.nodeInfo), JSON.stringify(nodes.items[0].metadata.labels));
await cluster.close();
