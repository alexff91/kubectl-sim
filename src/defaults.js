// Defaults a real API server fills in on create (pkg/apis/core/v1/defaults.go,
// pkg/apis/apps/v1/defaults.go), for the fields a learner sees in
// `kubectl get -o yaml` and `describe`. The one with behaviour attached:
// a container that sets a limit but no request gets request = limit, which
// is what makes a pod with only limits "Guaranteed".

function defaultProbe(p) {
  if (!p) return;
  p.timeoutSeconds ??= 1;
  p.periodSeconds ??= 10;
  p.successThreshold ??= 1;
  p.failureThreshold ??= 3;
  if (p.httpGet) p.httpGet.scheme ??= "HTTP";
}

function defaultContainer(c) {
  const tag = /:([^/:]+)$/.exec(c.image ?? "")?.[1];
  c.imagePullPolicy ??= !tag || tag === "latest" ? "Always" : "IfNotPresent";
  c.terminationMessagePath ??= "/dev/termination-log";
  c.terminationMessagePolicy ??= "File";
  c.resources ??= {};
  const lim = c.resources.limits;
  if (lim && Object.keys(lim).length) {
    c.resources.requests = { ...lim, ...(c.resources.requests ?? {}) };
  }
  for (const p of c.ports ?? []) p.protocol ??= "TCP";
  defaultProbe(c.livenessProbe);
  defaultProbe(c.readinessProbe);
  defaultProbe(c.startupProbe);
}

export function defaultPodSpec(spec) {
  if (!spec) return;
  for (const c of spec.containers ?? []) defaultContainer(c);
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
        defaultPodSpec(obj.spec.template?.spec);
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
