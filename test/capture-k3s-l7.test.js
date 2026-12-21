// Level 7 "Rollout and rollback" of the Kubernetes course, checked against what a real cluster
// printed: kubectl on k3s v1.34.1 (rancher/k3s:v1.34.1-k3s1), two captures on 21 Dec 2026 (239 and
// 126 commands). ReplicaSet names, ages and the order of ReplicaSets in a list (by name, and a
// name ends in a hash) are matched loosely; everything else is the real text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSimulation } from "./fixtures.js";

const deploy = (name, replicas, image, extra = "") => `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
spec:
  replicas: ${replicas}
${extra}  selector:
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
`;
const strat = (surge, unavailable) => `  strategy:\n    rollingUpdate:\n      maxSurge: ${surge}\n      maxUnavailable: ${unavailable}\n`;
const FILES = {
  "shop.yaml": deploy("shop", 3, "nginx:1.25"),
  "keep.yaml": deploy("keep", 2, "nginx:1.25", "  revisionHistoryLimit: 1\n"),
  "none.yaml": deploy("none", 2, "nginx:1.25", "  revisionHistoryLimit: 0\n"),
  "web.yaml": deploy("web", 4, "nginx:1.25"),
  "slow.yaml": deploy("web", 4, "nginx:1.25", strat(0, 1)),
  "safe.yaml": deploy("web", 4, "nginx:1.25", strat(1, 0)),
  "fast.yaml": deploy("web", 4, "nginx:1.25", strat("50%", "50%")),
  "zero.yaml": deploy("web", 4, "nginx:1.25", strat(0, 0)),
  "half.yaml": deploy("web", 4, "nginx:1.25", "  strategy:\n    rollingUpdate:\n      maxSurge: half\n"),
  "over.yaml": deploy("web", 4, "nginx:1.25", "  strategy:\n    rollingUpdate:\n      maxUnavailable: 150%\n"),
  "neg.yaml": deploy("web", 4, "nginx:1.25", "  strategy:\n    rollingUpdate:\n      maxSurge: -1\n"),
  "typo.yaml": deploy("web", 4, "nginx:1.25", "  strategy:\n    type: Recreated\n"),
  "mixed.yaml": deploy("web", 4, "nginx:1.25", "  strategy:\n    type: Recreate\n    rollingUpdate:\n      maxSurge: 1\n"),
  "recreate.yaml": deploy("web", 4, "nginx:1.25", "  strategy:\n    type: Recreate\n"),
  "api.yaml": deploy("api", 3, "nginx:1.25"),
  "late.yaml": deploy("late", 2, "nginx:1.25", "  progressDeadlineSeconds: 20\n"),
};
const world = async () => {
  const sim = await createSimulation({ files: FILES });
  const run = (line) => sim.run(line);
  const out = async (line) => (await run(line)).stdout;
  const err = async (line) => (await run(line)).stderr;
  const all = async (line) => (await run(line)).parts.map((p) => p.text).join("");
  // a change of the template, and the rollout it starts, to its end
  const roll = async (d, line) => {
    await run(line);
    await run(`kubectl rollout status deployment ${d}`);
  };
  return { sim, run, out, err, all, roll, wait: (s) => sim.advance(s * 1000) };
};
const history = (d, ...rows) => `deployment.apps/${d} \nREVISION  CHANGE-CAUSE\n${rows.map(([n, cause]) => `${n}         ${cause ?? "<none>"}`).join("\n")}\n\n`;
const image = (d) => `kubectl get deploy ${d} -o jsonpath={.spec.template.spec.containers[0].image}`;
const row = (text) => text.split("\n")[1].trim().split(/\s+/).slice(1, 4).join(" ");
const CAUSE = "kubernetes.io/change-cause";

test("annotate: every answer of the real kubectl", async () => {
  const { sim, out, err, wait } = await world();
  await out("kubectl apply -f shop.yaml");
  await wait(20);
  assert.equal(await out("kubectl annotate deployment shop team=web"), "deployment.apps/shop annotated\n");
  assert.equal(await err("kubectl annotate deployment shop team=ops"), "error: --overwrite is false but found the following declared annotation(s): 'team' already has a value (web)\n");
  assert.equal(await out("kubectl get deploy shop -o jsonpath={.metadata.annotations.team}"), "web");
  assert.equal(await out("kubectl annotate deployment shop team-"), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl annotate deployment shop team-"), "deployment.apps/shop annotated\n", "removing what is not there says the same");
  assert.equal(await out("kubectl get deploy shop -o jsonpath={.metadata.annotations.team}"), "");
  assert.equal(await err("kubectl annotate deployment nope team=web"), 'Error from server (NotFound): deployments.apps "nope" not found\n');
  assert.equal(await err("kubectl annotate pod nope a=b"), 'Error from server (NotFound): pods "nope" not found\n');
  for (const line of ["kubectl annotate deployment shop", "kubectl annotate deployment", "kubectl annotate deployment shop team"]) {
    assert.equal(await err(line), "error: at least one annotation update is required\n", line);
  }
  assert.equal(await err("kubectl annotate"), "error: one or more resources must be specified as <resource> <name> or <resource>/<name>\n");
  assert.equal(await out("kubectl annotate deployment/shop owner=ann"), "deployment.apps/shop annotated\n");
  sim.close();
});

test("rollout history: revisions, the note, and a note nobody rewrote", async () => {
  const { sim, out, err, roll, wait } = await world();
  await out("kubectl apply -f shop.yaml");
  await out("kubectl rollout status deployment shop");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1]));
  assert.equal(await out("kubectl get deploy shop -o jsonpath='{.metadata.annotations.deployment\\.kubernetes\\.io/revision}'"), "1");
  await roll("shop", "kubectl set image deployment shop shop=nginx:1.26");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2]));
  assert.equal(await out(`kubectl annotate deployment shop ${CAUSE}="nginx 1.26"`), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "nginx 1.26"]));
  // this one annotation is replaced without --overwrite
  assert.equal(await out(`kubectl annotate deployment shop ${CAUSE}="image nginx 1.26"`), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "image nginx 1.26"]));
  assert.equal(await out("kubectl rollout history deployment/shop"), history("shop", [1], [2, "image nginx 1.26"]));
  assert.equal(await out("kubectl rollout history deployment"), history("shop", [1], [2, "image nginx 1.26"]), "a kind without a name: every deployment");
  const two = await out("kubectl rollout history deployment shop --revision=2");
  assert.match(two, /^deployment\.apps\/shop with revision #2\nPod Template:\n  Labels: +app=shop\n +pod-template-hash=\w+\n  Annotations: +kubernetes\.io\/change-cause: image nginx 1\.26\n  Containers:\n   shop:\n    Image: +nginx:1\.26\n/);
  const one = await out("kubectl rollout history deployment shop --revision=1");
  assert.match(one, /Image:\s+nginx:1\.25\n/);
  assert.doesNotMatch(one, /Annotations/);
  assert.equal(await err("kubectl rollout history deployment shop --revision=9"), "error: unable to find the specified revision\n");
  assert.equal(await err("kubectl rollout history deployment shop --revision=abc"), `error: invalid argument "abc" for "--revision" flag: strconv.ParseInt: parsing "abc": invalid syntax\nSee 'kubectl rollout history --help' for usage.\n`);
  assert.equal(await err("kubectl rollout history deployment nope"), 'Error from server (NotFound): deployments.apps "nope" not found\n');
  assert.equal(await err("kubectl rollout history shop"), `error: the server doesn't have a resource type "shop"\n`);
  assert.equal(await err("kubectl rollout history"), "error: required resource not specified\n");
  // scaling is not a rollout
  await out("kubectl scale deployment shop --replicas=4");
  await wait(8);
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "image nginx 1.26"]));
  assert.equal(await out("kubectl get deploy shop -o jsonpath='{.metadata.annotations.deployment\\.kubernetes\\.io/revision}'"), "2");
  // a new ReplicaSet copies the Deployment's note as it stands
  await roll("shop", "kubectl set image deployment shop shop=nginx:1.27");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "image nginx 1.26"], [3, "image nginx 1.26"]));
  assert.equal(await out(`kubectl annotate deployment shop ${CAUSE}="nginx 1.27" --overwrite`), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "image nginx 1.26"], [3, "nginx 1.27"]));
  const sets = (await out("kubectl get rs -o 'custom-columns=PODS:.spec.replicas,IMAGE:.spec.template.spec.containers[0].image,REVISION:.metadata.annotations.deployment\\.kubernetes\\.io/revision'")).trimEnd().split("\n");
  assert.equal(sets[0], "PODS   IMAGE        REVISION");
  assert.deepEqual(sets.slice(1).sort(), ["0      nginx:1.25   1", "0      nginx:1.26   2", "4      nginx:1.27   3"]);
  assert.equal(await out("kubectl get deploy shop -o jsonpath={.spec.revisionHistoryLimit}"), "10");
  assert.equal(await out("kubectl get deploy shop -o jsonpath={.metadata.annotations.deployment\\.kubernetes\\.io/revision}"), "", "without quotes the shell takes the backslashes, and the path with plain dots finds nothing");

  // undo: the note travels with its revision, and the revision takes the next number
  assert.equal(await out("kubectl rollout undo deployment shop"), "deployment.apps/shop rolled back\n");
  await out("kubectl rollout status deployment shop");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [3, "nginx 1.27"], [4, "image nginx 1.26"]));
  assert.equal(await out(image("shop")), "nginx:1.26");
  assert.equal(await out("kubectl rollout undo deployment shop"), "deployment.apps/shop rolled back\n");
  await out("kubectl rollout status deployment shop");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [4, "image nginx 1.26"], [5, "nginx 1.27"]));
  assert.equal(await out(image("shop")), "nginx:1.27", "a second undo undoes the first");
  assert.equal(await out("kubectl rollout undo deployment shop --to-revision=1"), "deployment.apps/shop rolled back\n");
  await out("kubectl rollout status deployment shop");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [4, "image nginx 1.26"], [5, "nginx 1.27"], [6]));
  assert.match(await out("kubectl get deploy shop -o wide"), /\nshop +4\/4 +4 +4 +\S+ +shop +nginx:1\.25 +app=shop\n/);
  assert.equal(await err("kubectl rollout undo deployment shop --to-revision=1"), "error: unable to find specified revision 1 in history\n");
  assert.equal(await out("kubectl rollout undo deployment shop --to-revision=6"), "deployment.apps/shop skipped rollback (current template already matches revision 6)\n");
  assert.equal(await err("kubectl rollout undo deployment shop --to-revision=9"), "error: unable to find specified revision 9 in history\n");
  assert.equal(await err("kubectl rollout undo deployment shop --to-revision=-1"), "error: unable to find specified revision -1 in history\n");
  assert.equal(await err("kubectl rollout undo deployment shop --to-revision=abc"), `error: invalid argument "abc" for "--to-revision" flag: strconv.ParseInt: parsing "abc": invalid syntax\nSee 'kubectl rollout undo --help' for usage.\n`);
  assert.equal(await out("kubectl rollout undo deployment shop --to-revision=0"), "deployment.apps/shop rolled back\n", "0 is the same as no number");
  await out("kubectl rollout status deployment shop");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [4, "image nginx 1.26"], [6], [7, "nginx 1.27"]));
  assert.equal(await err("kubectl rollout undo deployment nope"), 'Error from server (NotFound): deployments.apps "nope" not found\n');
  assert.equal(await err("kubectl rollout undo"), "error: required resource not specified\n");
  sim.close();
});

test("revisionHistoryLimit: one old ReplicaSet kept, or none and no undo at all", async () => {
  const { sim, out, err, roll, wait } = await world();
  await out("kubectl apply -f keep.yaml");
  await out("kubectl rollout status deployment keep");
  await roll("keep", "kubectl set image deployment keep keep=nginx:1.26");
  await roll("keep", "kubectl set image deployment keep keep=nginx:1.27");
  await wait(5);
  assert.equal((await out("kubectl get rs")).trimEnd().split("\n").length, 3, "the current ReplicaSet and one old one");
  assert.equal(await out("kubectl rollout history deployment keep"), history("keep", [2], [3]));
  assert.equal(await err("kubectl rollout undo deployment keep --to-revision=1"), "error: unable to find specified revision 1 in history\n");
  await roll("keep", "kubectl rollout undo deployment keep");
  await wait(5);
  assert.equal(await out("kubectl rollout history deployment keep"), history("keep", [3], [4]));
  assert.equal(await out(image("keep")), "nginx:1.26");
  await out("kubectl apply -f none.yaml");
  await out("kubectl rollout status deployment none");
  await roll("none", "kubectl set image deployment none none=nginx:1.26");
  await wait(5);
  assert.equal(await out("kubectl rollout history deployment none"), history("none", [2]));
  assert.equal(await err("kubectl rollout undo deployment none"), 'error: no rollout history found for deployment "none"\n');
  sim.close();
});

test("a rollout that cannot finish stops where maxSurge and maxUnavailable say", async () => {
  // READY, UP-TO-DATE, AVAILABLE of four pods, 20 s after the image was changed to one that does not exist
  const cases = [
    ["web.yaml", '{"rollingUpdate":{"maxSurge":"25%","maxUnavailable":"25%"},"type":"RollingUpdate"}', "25% max unavailable, 25% max surge", "3/4 2 3"],
    ["slow.yaml", '{"rollingUpdate":{"maxSurge":0,"maxUnavailable":1},"type":"RollingUpdate"}', "1 max unavailable, 0 max surge", "3/4 1 3"],
    ["safe.yaml", '{"rollingUpdate":{"maxSurge":1,"maxUnavailable":0},"type":"RollingUpdate"}', "0 max unavailable, 1 max surge", "4/4 1 4"],
    ["fast.yaml", '{"rollingUpdate":{"maxSurge":"50%","maxUnavailable":"50%"},"type":"RollingUpdate"}', "50% max unavailable, 50% max surge", "2/4 4 2"],
  ];
  for (const [file, json, line, stuck] of cases) {
    const { sim, out, all, wait } = await world();
    await out(`kubectl apply -f ${file}`);
    await out("kubectl rollout status deployment web");
    assert.equal(await out("kubectl get deploy web -o jsonpath={.spec.strategy}"), json, file);
    const d = await out("kubectl describe deployment web");
    assert.ok(d.includes(`StrategyType:           RollingUpdate\n`) && d.includes(`RollingUpdateStrategy:  ${line}\n`), `${file}:\n${d}`);
    await out("kubectl set image deployment web web=nginx:9.9");
    await wait(20);
    assert.equal(row(await out("kubectl get deploy web")), stuck, file);
    assert.match(await all("kubectl rollout status deployment web --timeout=5s"), /\nerror: timed out waiting for the condition\n$/);
    assert.equal(await out("kubectl rollout undo deployment web"), "deployment.apps/web rolled back\n");
    assert.match(await out("kubectl rollout status deployment web"), /deployment "web" successfully rolled out\n$/);
    assert.equal(row(await out("kubectl get deploy web")), "4/4 4 4", file);
    sim.close();
  }
});

test("a strategy the API server refuses, in its words", async () => {
  const { sim, out, err, wait } = await world();
  await out("kubectl apply -f web.yaml");
  await wait(20);
  const no = (text) => `The Deployment "web" is invalid: ${text}\n`;
  assert.equal(await err("kubectl apply -f zero.yaml"), no("spec.strategy.rollingUpdate.maxUnavailable: Invalid value: 0: may not be 0 when `maxSurge` is 0"));
  assert.equal(await err("kubectl apply -f half.yaml"), no(`spec.strategy.rollingUpdate.maxSurge: Invalid value: "half": a valid percent string must be a numeric string followed by an ending '%' (e.g. '1%',  or '93%', regex used for validation is '[0-9]+%')`));
  assert.equal(await err("kubectl apply -f over.yaml"), no('spec.strategy.rollingUpdate.maxUnavailable: Invalid value: "150%": must not be greater than 100%'));
  assert.equal(await err("kubectl apply -f neg.yaml"), no("spec.strategy.rollingUpdate.maxSurge: Invalid value: -1: must be greater than or equal to 0"));
  assert.equal(await err("kubectl apply -f typo.yaml"), no('spec.strategy: Unsupported value: {"Type":"Recreated","RollingUpdate":null}: supported values: "Recreate", "RollingUpdate"'));
  assert.equal(await err("kubectl apply -f mixed.yaml"), no("spec.strategy.rollingUpdate: Forbidden: may not be specified when strategy `type` is 'Recreate'"));
  assert.equal(await out("kubectl get deploy web -o jsonpath={.spec.strategy}"), '{"rollingUpdate":{"maxSurge":"25%","maxUnavailable":"25%"},"type":"RollingUpdate"}', "nothing was changed");
  sim.close();
});

test("Recreate: no figures, every old pod gone first, and a deployment deleted in the second its pods were made", async () => {
  const { sim, out, all, wait } = await world();
  await out("kubectl apply -f web.yaml");
  await out("kubectl rollout status deployment web");
  assert.equal(await out("kubectl apply -f recreate.yaml"), "deployment.apps/web configured\n");
  assert.equal(await out("kubectl get deploy web -o jsonpath={.spec.strategy}"), '{"type":"Recreate"}', "the figures the API server had filled in are gone");
  const d = await out("kubectl describe deployment web");
  assert.ok(d.includes("StrategyType:       Recreate\n"), d);
  assert.doesNotMatch(d, /RollingUpdateStrategy/);
  assert.equal(await out("kubectl rollout history deployment web"), "deployment.apps/web \nREVISION  CHANGE-CAUSE\n1         <none>\n\n", "a strategy is not part of the template: no new revision");
  await out("kubectl set image deployment web web=nginx:9.9");
  await wait(20);
  assert.equal(row(await out("kubectl get deploy web")), "0/4 4 0", "nothing is left serving");
  const pods = (await out("kubectl get pods")).trimEnd().split("\n").slice(1);
  assert.equal(pods.length, 4);
  for (const p of pods) assert.match(p, /^web-\w+-\w+ +0\/1 +(ImagePullBackOff|ErrImagePull) +0 +\d+s$/);
  assert.match(await all("kubectl rollout status deployment web --timeout=5s"), /\nerror: timed out waiting for the condition\n$/);
  await out("kubectl rollout undo deployment web");
  assert.match(await out("kubectl rollout status deployment web"), /deployment "web" successfully rolled out\n$/);
  // back to a rolling update: the default figures return
  await out("kubectl apply -f web.yaml");
  assert.equal(await out("kubectl get deploy web -o jsonpath={.spec.strategy}"), '{"rollingUpdate":{"maxSurge":"25%","maxUnavailable":"25%"},"type":"RollingUpdate"}');
  // `delete` used to wait for ever here: the pods are a second old, the garbage collector and
  // kubectl delete the same pod, and one of the two waits on a lock that runs on the clock
  const t0 = Date.now();
  const gone = await Promise.race([out("kubectl delete deployment web"), new Promise((r) => setTimeout(() => r("HUNG"), 20000))]);
  assert.equal(gone, 'deployment.apps "web" deleted from default namespace\n', `after ${Date.now() - t0} ms`);
  await wait(40);
  assert.equal(await all("kubectl get pods"), "No resources found in default namespace.\n");
  sim.close();
});

test("pause and resume: nothing rolls out, two changes become one revision", async () => {
  const { sim, out, err, all, wait } = await world();
  await out("kubectl apply -f api.yaml");
  await out("kubectl rollout status deployment api");
  assert.equal(await out("kubectl rollout pause deployment api"), "deployment.apps/api paused\n");
  assert.equal(await err("kubectl rollout pause deployment api"), 'error: deployments.apps "api" is already paused\n');
  assert.equal(await out("kubectl get deploy api -o jsonpath={.spec.paused}"), "true");
  assert.equal(await out("kubectl set image deployment api api=nginx:1.26"), "deployment.apps/api image updated\n");
  await wait(5);
  assert.equal((await out("kubectl get rs")).trimEnd().split("\n").length, 2, "no ReplicaSet for the new template");
  assert.equal(row(await out("kubectl get deploy api")), "3/3 0 3");
  assert.match(await out("kubectl get deploy api -o wide"), /\napi +3\/3 +0 +3 +\S+ +api +nginx:1\.26 +app=api\n/);
  assert.equal(await all("kubectl rollout status deployment api --timeout=5s"), 'Waiting for deployment "api" rollout to finish: 0 out of 3 new replicas have been updated...\nerror: timed out waiting for the condition\n');
  assert.equal(await out("kubectl rollout history deployment api"), history("api", [1]));
  const d = await out("kubectl describe deployment api");
  assert.match(d, /\nAnnotations: +deployment\.kubernetes\.io\/revision: 1\n/);
  assert.match(d, /\nReplicas: +3 desired \| 0 updated \| 3 total \| 3 available \| 0 unavailable\n/);
  assert.match(d, /\n  Progressing +Unknown +DeploymentPaused\nOldReplicaSets: +api-\w+ \(3\/3 replicas created\)\nNewReplicaSet: +<none>\n/);
  assert.equal(await out("kubectl set resources deployment api --limits=memory=128Mi"), "deployment.apps/api resource requirements updated\n");
  // with one revision there is nothing to go back to, and that is said before "paused"
  assert.equal(await err("kubectl rollout undo deployment api"), 'error: no rollout history found for deployment "api"\n');
  assert.equal(await err("kubectl rollout restart deployment api"), `error: deployments.apps "api" can't restart paused deployment (run rollout resume first)\n`);
  // scaling is not a rollout
  await out("kubectl scale deployment api --replicas=4");
  await wait(8);
  assert.equal(row(await out("kubectl get deploy api")), "4/4 0 4");
  assert.equal(await out("kubectl rollout resume deployment api"), "deployment.apps/api resumed\n");
  assert.match(await out("kubectl rollout status deployment api"), /deployment "api" successfully rolled out\n$/);
  assert.equal(await out("kubectl rollout history deployment api"), history("api", [1], [2]));
  assert.match(await out("kubectl rollout history deployment api --revision=2"), /Image: +nginx:1\.26\n    Port: +<none>\n    Host Port: +<none>\n    Limits:\n      memory: +128Mi\n/);
  assert.equal(await err("kubectl rollout resume deployment api"), 'error: deployments.apps "api" is not paused\n');
  assert.equal(await out("kubectl get deploy api -o jsonpath={.spec.paused}"), "");
  assert.match(await out("kubectl describe deployment api"), /\n  Progressing +True +NewReplicaSetAvailable\n/);
  assert.equal(await err("kubectl rollout pause deployment nope"), 'Error from server (NotFound): deployments.apps "nope" not found\n');
  assert.equal(await err("kubectl rollout pause pod nope"), 'Error from server (NotFound): pods "nope" not found\n');
  assert.equal(await err("kubectl rollout pause api"), `error: the server doesn't have a resource type "api"\n`);
  assert.equal(await err("kubectl rollout pause"), "error: required resource not specified\n");
  assert.equal(await err("kubectl rollout resume"), "error: required resource not specified\n");
  assert.equal(await out("kubectl rollout pause deployment/api"), "deployment.apps/api paused\n");
  assert.equal(await out("kubectl rollout resume deployment/api"), "deployment.apps/api resumed\n");
  assert.equal(await err("kubectl rollout sideways deployment api"), `error: unknown command "sideways deployment api"\nSee 'kubectl rollout -h' for help and examples\n`);
  // a restart is a rollout of its own, with the time in the template
  assert.equal(await out("kubectl rollout restart deployment api"), "deployment.apps/api restarted\n");
  await out("kubectl rollout status deployment api");
  assert.equal(await out("kubectl rollout history deployment api"), history("api", [1], [2], [3]));
  assert.match(await out("kubectl rollout history deployment api --revision=3"), /\n  Annotations: +kubectl\.kubernetes\.io\/restartedAt: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n/);
  sim.close();
});

test("the progress deadline: exceeded, and forgotten the moment the rollout is undone", async () => {
  const { sim, out, err, wait } = await world();
  const reason = `kubectl get deploy late -o jsonpath='{.status.conditions[?(@.type=="Progressing")].reason}'`;
  await out("kubectl apply -f late.yaml");
  await out("kubectl rollout status deployment late");
  assert.equal(await out(reason), "NewReplicaSetAvailable");
  await out("kubectl set image deployment late late=nginx:9.9");
  await wait(5);
  assert.equal(await out(reason), "ReplicaSetUpdated");
  await wait(30);
  assert.equal(await err("kubectl rollout status deployment late"), 'error: deployment "late" exceeded its progress deadline\n');
  assert.equal(row(await out("kubectl get deploy late")), "2/2 1 2");
  assert.equal(await out(reason), "ProgressDeadlineExceeded");
  assert.match(await out(`kubectl get deploy late -o jsonpath='{.status.conditions[?(@.type=="Progressing")].message}'`), /^ReplicaSet "late-\w+" has timed out progressing\.$/);
  assert.equal(await out("kubectl rollout undo deployment late"), "deployment.apps/late rolled back\n");
  // real: `rollout status` 300 ms after the undo already says this; the verdict was about the other ReplicaSet
  const after = await sim.run("kubectl rollout status deployment late");
  assert.equal(after.stderr, "");
  assert.match(after.stdout, /deployment "late" successfully rolled out\n$/);
  assert.equal(await out(reason), "NewReplicaSetAvailable");
  assert.equal(await out("kubectl get deploy late -o jsonpath={.spec.progressDeadlineSeconds}"), "20");
  sim.close();
});

test("events of one kind: nine as they are, the rest combined into one line", async () => {
  const { sim, out, roll } = await world();
  await out("kubectl apply -f shop.yaml");
  await out("kubectl rollout status deployment shop");
  await roll("shop", "kubectl set image deployment shop shop=nginx:1.26");
  // 1 + 6 events so far: every one on its own line
  let ev = (await out("kubectl describe deployment shop")).split("Events:\n")[1].trimEnd().split("\n").slice(2);
  assert.equal(ev.length, 7);
  assert.ok(ev.every((l) => /^  Normal  ScalingReplicaSet  \S+ +deployment-controller  Scaled (up|down) replica set shop-\w+ from \d to \d$/.test(l)), ev.join("\n"));
  await roll("shop", "kubectl set image deployment shop shop=nginx:1.27");
  // 13 by now. Real, 21 Dec 2026: nine lines, then
  //   Normal  ScalingReplicaSet  2s (x7 over 17s)  deployment-controller  (combined from similar events): Scaled down replica set shop-5566f54fd9 from 1 to 0
  ev = (await out("kubectl describe deployment shop")).split("Events:\n")[1].trimEnd().split("\n").slice(2);
  assert.equal(ev.length, 10, ev.join("\n"));
  assert.ok(ev.slice(0, 9).every((l) => !l.includes("combined")));
  assert.match(ev[9], /^  Normal  ScalingReplicaSet  \d+s \(x4 over \d+s\) +deployment-controller  \(combined from similar events\): Scaled down replica set shop-\w+ from 1 to 0$/);
  sim.close();
});

// The second capture (126 commands): the answers the simulator had guessed. Eight of 32 were wrong.
test("second capture: what was guessed, as the real kubectl answered", async () => {
  const { sim, run, out, err, roll, wait } = await world();
  // before any deployment exists
  assert.deepEqual(await run("kubectl rollout history deployment").then((r) => [r.stdout, r.stderr, r.code]), ["", "", 0], "nothing at all, and no error");
  assert.equal(await err("kubectl rollout status"), "error: required resource not specified\n");
  const bare = await run("kubectl rollout");
  assert.equal(bare.code, 1);
  assert.match(bare.stdout + bare.stderr, /^Manage the rollout of one or many resources\.\n[\s\S]*\nAvailable Commands:\n  history       View rollout history\n  pause         Mark the provided resource as paused\n  restart       Restart a resource\n  resume        Resume a paused resource\n  status        Show the status of the rollout\n  undo          Undo a previous rollout\n\nUsage:\n  kubectl rollout SUBCOMMAND \[options\]\n/);
  assert.equal(await err("kubectl rollout undo deployment nope --to-revision=2"), 'Error from server (NotFound): deployments.apps "nope" not found\n');
  await out("kubectl apply -f shop.yaml");
  await out("kubectl rollout status deployment shop");
  assert.equal(await err("kubectl rollout undo deployment shop"), 'error: no rollout history found for deployment "shop"\n', "one revision: nothing to go back to");
  assert.equal(await out("kubectl rollout history deployment shop --revision=0"), history("shop", [1]), "0 is no revision named");
  await roll("shop", "kubectl set image deployment shop shop=nginx:1.26");
  // a note under another name is an annotation like any other
  assert.equal(await out('kubectl annotate deployment shop change-cause="nginx 1.26"'), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2]));
  await out(`kubectl annotate deployment shop ${CAUSE}="nginx 1.26"`);
  await roll("shop", "kubectl set image deployment shop shop=nginx:1.27");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "nginx 1.26"], [3, "nginx 1.26"]));
  // taking the note off the Deployment does not take it off the ReplicaSet that copied it
  assert.equal(await out(`kubectl annotate deployment shop ${CAUSE}-`), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "nginx 1.26"], [3, "nginx 1.26"]));
  assert.equal(await out(`kubectl annotate deployment shop ${CAUSE}="nginx 1.27"`), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [1], [2, "nginx 1.26"], [3, "nginx 1.27"]));
  // --revision belongs to status and history, not to undo
  assert.equal(await err("kubectl rollout status deployment shop --revision=2"), "error: desired revision (2) is different from the running revision (3)\n");
  assert.match(await out("kubectl rollout status deployment shop --revision=3"), /deployment "shop" successfully rolled out\n$/);
  assert.equal(await err("kubectl rollout undo deployment shop --revision=2"), "error: unknown flag: --revision\nSee 'kubectl rollout undo --help' for usage.\n");
  assert.equal(await out(image("shop")), "nginx:1.27", "and nothing was rolled back");
  assert.equal(await err("kubectl rollout resume deployment shop --replicas=5"), "error: unknown flag: --replicas\nSee 'kubectl rollout resume --help' for usage.\n");
  // annotations: the same value again is fine, two clashes are named in the order of their keys
  await out("kubectl annotate deployment shop team=web");
  assert.equal(await out("kubectl annotate deployment shop team=web"), "deployment.apps/shop annotated\n");
  await out("kubectl annotate deployment shop owner=ann");
  assert.equal(await err("kubectl annotate deployment shop team=ops owner=bob"), "error: --overwrite is false but found the following declared annotation(s): 'owner' already has a value (ann); 'team' already has a value (web)\n");
  assert.equal(await out("kubectl annotate deployment shop team=ops --overwrite"), "deployment.apps/shop annotated\n");
  assert.equal(await out("kubectl get deployment shop -o jsonpath='{.metadata.annotations.team} {.metadata.annotations.owner}'"), "ops ann");
  assert.equal(await err("kubectl annotate deployment team=x"), "error: resource(s) were provided, but no name was specified\n");
  await out("kubectl run solo --image=nginx:1.25");
  await wait(8);
  assert.equal(await out("kubectl annotate pod solo seen=yes"), "pod/solo annotated\n");
  assert.equal(await err("kubectl rollout pause pod solo"), 'error: pods "solo" pausing is not supported\n');
  assert.equal(await err("kubectl rollout resume pod solo"), 'error: pods "solo" resuming is not supported\n');
  assert.equal(await err("kubectl rollout history pod solo"), 'error: no history viewer has been implemented for "Pod"\n');
  // an image set back by hand is the old ReplicaSet again, under the next number
  await roll("shop", "kubectl set image deployment shop shop=nginx:1.25");
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [2, "nginx 1.26"], [3, "nginx 1.27"], [4, "nginx 1.27"]));
  // paused with two revisions and more: undo is refused for being paused, whatever the number
  await out("kubectl rollout pause deployment shop");
  const PAUSED = "error: you cannot rollback a paused deployment; resume it first with 'kubectl rollout resume' and try again\n";
  assert.equal(await err("kubectl rollout undo deployment shop"), PAUSED);
  assert.equal(await err("kubectl rollout undo deployment shop --to-revision=2"), PAUSED);
  assert.equal(await err("kubectl rollout undo deployment shop --to-revision=9"), "error: unable to find specified revision 9 in history\n");
  // two wrong figures at once come as a list
  await out("kubectl apply -f web.yaml");
  await sim.fs.writeFile("both.yaml", deploy("web", 4, "nginx:1.25", strat(-1, "150%")));
  assert.equal(
    await err("kubectl apply -f both.yaml"),
    'The Deployment "web" is invalid: \n* spec.strategy.rollingUpdate.maxSurge: Invalid value: -1: must be greater than or equal to 0\n* spec.strategy.rollingUpdate.maxUnavailable: Invalid value: "150%": must not be greater than 100%\n',
  );
  await sim.fs.writeFile("zeropct.yaml", deploy("web", 4, "nginx:1.25", strat(0, "0%")));
  assert.equal(await err("kubectl apply -f zeropct.yaml"), 'The Deployment "web" is invalid: spec.strategy.rollingUpdate.maxUnavailable: Invalid value: "0%": may not be 0 when `maxSurge` is 0\n');
  await sim.fs.writeFile("odd.yaml", deploy("odd", 1, "nginx:1.25", "  strategy:\n    maxSurge: 1\n"));
  assert.equal(await err("kubectl apply -f odd.yaml"), 'Error from server (BadRequest): error when creating "odd.yaml": Deployment in version "v1" cannot be handled as a Deployment: strict decoding error: unknown field "spec.strategy.maxSurge"\n');
  sim.close();
});

test("history typed right after an undo, with no time between the two, already has the new numbers", async () => {
  // real, second capture: `rollout undo --to-revision=1`, then at once `rollout history`: 2, 3, 4.
  // The simulator said 1, 2, 3 when nothing but the two commands ran (a lesson card showed it).
  const { sim, out, wait } = await world();
  await out("kubectl apply -f shop.yaml");
  await wait(30);
  await out("kubectl set image deployment shop shop=nginx:1.26");
  await wait(60);
  await out("kubectl set image deployment shop shop=nginx:1.27");
  await wait(60);
  const [undo, list] = [await out("kubectl rollout undo deployment shop --to-revision=1"), await out("kubectl rollout history deployment shop")];
  assert.equal(undo, "deployment.apps/shop rolled back\n");
  assert.equal(list, history("shop", [2], [3], [4]));
  // and a resumed deployment has its new revision in the list at once
  await wait(60);
  // (a change that no kept ReplicaSet has: a limit. A paused deployment set back to an image an
  // old ReplicaSet runs was not captured on the real cluster, so it is not pinned here.)
  await out("kubectl rollout pause deployment shop");
  await out("kubectl set resources deployment shop --limits=memory=128Mi");
  await wait(30);
  assert.equal(await out("kubectl rollout history deployment shop"), history("shop", [2], [3], [4]));
  const [resume, after] = [await out("kubectl rollout resume deployment shop"), await out("kubectl rollout history deployment shop")];
  assert.equal(resume, "deployment.apps/shop resumed\n");
  assert.equal(after, history("shop", [2], [3], [4], [5]));
  sim.close();
});
