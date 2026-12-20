// Defaults a real API server fills in on create (pkg/apis/core/v1/defaults.go,
// pkg/apis/apps/v1/defaults.go), for the fields a learner sees in
// `kubectl get -o yaml` and `describe`. The one with behaviour attached:
// a container that sets a limit but no request gets request = limit, which
// is what makes a pod with only limits "Guaranteed".

import { canonicalQuantity } from "./describe.js";

function defaultProbe(p) {
  if (!p) return;
  p.timeoutSeconds ??= 1;
  p.periodSeconds ??= 10;
  p.successThreshold ??= 1;
  p.failureThreshold ??= 3;
  if (p.httpGet) p.httpGet.scheme ??= "HTTP";
}

// The API server stores a quantity in its canonical form: 0.1 -> 100m, 1000m -> 1, 0.5Gi -> 512Mi,
// 1024Mi -> 1Gi; 128M and 1G stay as written (k3s v1.34.1, 20 Dec 2026).
function canonicalResources(r) {
  for (const key of ["limits", "requests"]) {
    const list = r?.[key];
    if (!list || typeof list !== "object") continue;
    for (const k of Object.keys(list)) list[k] = canonicalQuantity(list[k]);
  }
}

function defaultContainer(c, inPod = true) {
  const tag = /:([^/:]+)$/.exec(c.image ?? "")?.[1];
  c.imagePullPolicy ??= !tag || tag === "latest" ? "Always" : "IfNotPresent";
  c.terminationMessagePath ??= "/dev/termination-log";
  c.terminationMessagePolicy ??= "File";
  c.resources ??= {};
  canonicalResources(c.resources);
  // Only in a Pod: a Deployment's template keeps what was written. `kubectl get deploy -o
  // jsonpath` of a template with only limits prints only limits; its pods have both
  // (k3s v1.34.1, 20 Dec 2026).
  const lim = inPod ? c.resources.limits : undefined;
  if (lim && Object.keys(lim).length) {
    c.resources.requests = { ...lim, ...(c.resources.requests ?? {}) };
  }
  for (const p of c.ports ?? []) p.protocol ??= "TCP";
  defaultProbe(c.livenessProbe);
  defaultProbe(c.readinessProbe);
  defaultProbe(c.startupProbe);
}

export function defaultPodSpec(spec, inPod = true) {
  if (!spec) return;
  for (const c of spec.containers ?? []) defaultContainer(c, inPod);
  spec.restartPolicy ??= "Always";
  spec.dnsPolicy ??= "ClusterFirst";
  spec.schedulerName ??= "default-scheduler";
  spec.securityContext ??= {};
  spec.terminationGracePeriodSeconds ??= 30;
}

export function applyDefaults(obj) {
  switch (obj.kind) {
    case "Pod":
      defaultPodSpec(obj.spec);
      break;
    case "Deployment":
    case "ReplicaSet":
      if (obj.spec) {
        obj.spec.replicas ??= 1;
        defaultPodSpec(obj.spec.template?.spec, false);
      }
      break;
    case "Service":
      if (obj.spec) {
        obj.spec.type ??= "ClusterIP";
        obj.spec.sessionAffinity ??= "None";
        obj.spec.internalTrafficPolicy ??= "Cluster";
        obj.spec.ipFamilies ??= ["IPv4"];
        obj.spec.ipFamilyPolicy ??= "SingleStack";
        if (obj.spec.type === "NodePort" || obj.spec.type === "LoadBalancer") obj.spec.externalTrafficPolicy ??= "Cluster";
        for (const p of obj.spec.ports ?? []) {
          p.protocol ??= "TCP";
          p.targetPort ??= p.port;
        }
      }
      break;
  }
  return obj;
}
