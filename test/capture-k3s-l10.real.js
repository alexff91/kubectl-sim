// The answers of a real cluster, verbatim: kubectl on k3s v1.34.1, one scripted run on 26 Dec 2026
// (Level 10: CrashLoopBackOff, exit codes, events, a rollout stuck on a crashing version).
// Generated from that capture; do not edit by hand. Each step is a file written, a wait, or a
// command with the answer it got (stdout and stderr together) and its exit code.
export const RUN = [
 {
  "tool": "kubectl",
  "line": "version",
  "real": "Client Version: v1.34.1+k3s1\nKustomize Version: v5.7.1\nServer Version: v1.34.1+k3s1",
  "rc": 0
 },
 {
  "file": "api.yaml",
  "text": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: api\nspec:\n  containers:\n  - name: api\n    image: busybox:1.36\n    command: [\"sh\", \"-c\", \"echo starting api; echo DATABASE_URL is not set; exit 1\"]\n"
 },
 {
  "file": "fixed.yaml",
  "text": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: api\nspec:\n  containers:\n  - name: api\n    image: busybox:1.36\n    env:\n    - name: DATABASE_URL\n      value: postgres://db:5432/shop\n    command: [\"sh\", \"-c\", \"echo starting api; echo connected to $DATABASE_URL; sleep 3600\"]\n"
 },
 {
  "tool": "kubectl",
  "line": "apply -f api.yaml",
  "real": "pod/api created",
  "rc": 0
 },
 {
  "wait": 3000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME   READY   STATUS    RESTARTS   AGE\napi    1/1     Running   0          4s",
  "rc": 0
 },
 {
  "wait": 27000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME   READY   STATUS             RESTARTS      AGE\napi    0/1     CrashLoopBackOff   2 (13s ago)   31s",
  "rc": 0
 },
 {
  "wait": 30000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME   READY   STATUS             RESTARTS      AGE\napi    0/1     CrashLoopBackOff   3 (20s ago)   61s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "describe pod api",
  "real": "Name:             api\nNamespace:        default\nPriority:         0\nService Account:  default\nNode:             5651164a982b/172.17.0.2\nStart Time:       Sat, 26 Dec 2026 03:21:59 +0000\nLabels:           <none>\nAnnotations:      <none>\nStatus:           Running\nIP:               10.42.0.3\nIPs:\n  IP:  10.42.0.3\nContainers:\n  api:\n    Container ID:  containerd://3333607298140766eb7d35acd5cb73e26a380d3bbd65d613b033e07faad51bb7\n    Image:         busybox:1.36\n    Image ID:      docker.io/library/busybox@sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662\n    Port:          <none>\n    Host Port:     <none>\n    Command:\n      sh\n      -c\n      echo starting api; echo DATABASE_URL is not set; exit 1\n    State:          Waiting\n      Reason:       CrashLoopBackOff\n    Last State:     Terminated\n      Reason:       Error\n      Exit Code:    1\n      Started:      Sat, 26 Dec 2026 03:22:40 +0000\n      Finished:     Sat, 26 Dec 2026 03:22:40 +0000\n    Ready:          False\n    Restart Count:  3\n    Environment:    <none>\n    Mounts:\n      /var/run/secrets/kubernetes.io/serviceaccount from kube-api-access-9f5n7 (ro)\nConditions:\n  Type                        Status\n  PodReadyToStartContainers   True \n  Initialized                 True \n  Ready                       False \n  ContainersReady             False \n  PodScheduled                True \nVolumes:\n  kube-api-access-9f5n7:\n    Type:                    Projected (a volume that contains injected data from multiple sources)\n    TokenExpirationSeconds:  3607\n    ConfigMapName:           kube-root-ca.crt\n    Optional:                false\n    DownwardAPI:             true\nQoS Class:                   BestEffort\nNode-Selectors:              <none>\nTolerations:                 node.kubernetes.io/not-ready:NoExecute op=Exists for 300s\n                             node.kubernetes.io/unreachable:NoExecute op=Exists for 300s\nEvents:\n  Type     Reason     Age                From               Message\n  ----     ------     ----               ----               -------\n  Normal   Scheduled  61s                default-scheduler  Successfully assigned default/api to 5651164a982b\n  Normal   Pulling    60s                kubelet            Pulling image \"busybox:1.36\"\n  Normal   Pulled     58s                kubelet            Successfully pulled image \"busybox:1.36\" in 2.164s (2.164s including waiting). Image size: 1906887 bytes.\n  Normal   Created    20s (x4 over 58s)  kubelet            Created container: api\n  Normal   Started    20s (x4 over 58s)  kubelet            Started container api\n  Normal   Pulled     20s (x3 over 57s)  kubelet            Container image \"busybox:1.36\" already present on machine\n  Warning  BackOff    6s (x6 over 56s)   kubelet            Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs api",
  "real": "starting api\nDATABASE_URL is not set",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs api --previous",
  "real": "starting api\nDATABASE_URL is not set",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs api -p",
  "real": "starting api\nDATABASE_URL is not set",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs api --tail=1",
  "real": "DATABASE_URL is not set",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs api --previous --timestamps",
  "real": "2026-12-26T03:22:40.801554499Z starting api\n2026-12-26T03:22:40.801847779Z DATABASE_URL is not set",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod api -o jsonpath='{.status.containerStatuses[0].restartCount}'",
  "real": "3",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod api -o jsonpath='{.status.containerStatuses[0].state.waiting.reason}'",
  "real": "CrashLoopBackOff",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod api -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'",
  "real": "Error",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod api -o jsonpath='{.status.containerStatuses[0].lastState.terminated.exitCode}'",
  "real": "1",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod api -o jsonpath='{.status.containerStatuses[0].state.waiting.message}'",
  "real": "back-off 40s restarting failed container=api pod=api_default(560e079a-648e-46da-b466-b8bcc2d4d640)",
  "rc": 0
 },
 {
  "wait": 120000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME   READY   STATUS             RESTARTS      AGE\napi    0/1     CrashLoopBackOff   5 (17s ago)   3m3s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "apply -f fixed.yaml",
  "real": "The Pod \"api\" is invalid: spec: Forbidden: pod updates may not change fields other than `spec.containers[*].image`,`spec.initContainers[*].image`,`spec.activeDeadlineSeconds`,`spec.tolerations` (only additions to existing tolerations),`spec.terminationGracePeriodSeconds` (allow it to be set to 1 if it was previously negative)\n@@ -96,13 +96,19 @@\n    \"Command\": [\n     \"sh\",\n     \"-c\",\n-    \"echo starting api; echo DATABASE_URL is not set; exit 1\"\n+    \"echo starting api; echo connected to $DATABASE_URL; sleep 3600\"\n    ],\n    \"Args\": null,\n    \"WorkingDir\": \"\",\n    \"Ports\": null,\n    \"EnvFrom\": null,\n-   \"Env\": null,\n+   \"Env\": [\n+    {\n+     \"Name\": \"DATABASE_URL\",\n+     \"Value\": \"postgres://db:5432/shop\",\n+     \"ValueFrom\": null\n+    }\n+   ],\n    \"Resources\": {\n     \"Limits\": null,\n     \"Requests\": null,\n",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "delete pod api",
  "real": "pod \"api\" deleted from default namespace",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "apply -f fixed.yaml",
  "real": "pod/api created",
  "rc": 0
 },
 {
  "wait": 5000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME   READY   STATUS    RESTARTS   AGE\napi    1/1     Running   0          5s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs api",
  "real": "starting api\nconnected to postgres://db:5432/shop",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs api --previous",
  "real": "Error from server (BadRequest): previous terminated container \"api\" in pod \"api\" not found",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "delete pod api --wait=false",
  "real": "pod \"api\" deleted from default namespace",
  "rc": 0
 },
 {
  "wait": 35000
 },
 {
  "file": "once.yaml",
  "text": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: once\nspec:\n  containers:\n  - name: once\n    image: busybox:1.36\n    command: [\"sh\", \"-c\", \"echo migrated 3 tables\"]\n"
 },
 {
  "file": "hog.yaml",
  "text": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: hog\nspec:\n  containers:\n  - name: hog\n    image: ghcr.io/colinianking/stress-ng\n    imagePullPolicy: IfNotPresent\n    args: [\"--vm\", \"1\", \"--vm-bytes\", \"250M\"]\n    resources:\n      limits:\n        memory: 100Mi\n"
 },
 {
  "tool": "kubectl",
  "line": "apply -f api.yaml",
  "real": "pod/api created",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "apply -f once.yaml",
  "real": "pod/once created",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "apply -f hog.yaml",
  "real": "pod/hog created",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "run job1 --image=busybox:1.36 --restart=Never -- sh -c 'echo migrated 3 tables'",
  "real": "pod/job1 created",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "run job2 --image=busybox:1.36 --restart=Never -- sh -c 'echo migration failed; exit 2'",
  "real": "pod/job2 created",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "run job3 --image=busybox:1.36 --restart=OnFailure -- sh -c 'echo migrated 3 tables'",
  "real": "pod/job3 created",
  "rc": 0
 },
 {
  "wait": 60000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME   READY   STATUS             RESTARTS      AGE\napi    0/1     CrashLoopBackOff   3 (20s ago)   62s\nhog    0/1     OOMKilled          3 (37s ago)   62s\njob1   0/1     Completed          0             61s\njob2   0/1     Error              0             61s\njob3   0/1     Completed          0             61s\nonce   0/1     CrashLoopBackOff   3 (17s ago)   62s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pods -o custom-columns=NAME:.metadata.name,REASON:.status.containerStatuses[0].lastState.terminated.reason,CODE:.status.containerStatuses[0].lastState.terminated.exitCode",
  "real": "NAME   REASON      CODE\napi    Error       1\nhog    OOMKilled   137\njob1   <none>      <none>\njob2   <none>      <none>\njob3   <none>      <none>\nonce   Completed   0",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pods -o custom-columns=NAME:.metadata.name,RESTARTS:.status.containerStatuses[0].restartCount,REASON:.status.containerStatuses[0].state.terminated.reason,CODE:.status.containerStatuses[0].state.terminated.exitCode",
  "real": "NAME   RESTARTS   REASON      CODE\napi    3          <none>      <none>\nhog    3          OOMKilled   137\njob1   0          Completed   0\njob2   0          Error       2\njob3   0          Completed   0\nonce   3          <none>      <none>",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "describe pod once",
  "real": "Name:             once\nNamespace:        default\nPriority:         0\nService Account:  default\nNode:             5651164a982b/172.17.0.2\nStart Time:       Sat, 26 Dec 2026 03:25:45 +0000\nLabels:           <none>\nAnnotations:      <none>\nStatus:           Running\nIP:               10.42.0.6\nIPs:\n  IP:  10.42.0.6\nContainers:\n  once:\n    Container ID:  containerd://27d469362a2de5c27c9307e75dff32671ff45a23d32bbde3b4135d20a1215f44\n    Image:         busybox:1.36\n    Image ID:      docker.io/library/busybox@sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662\n    Port:          <none>\n    Host Port:     <none>\n    Command:\n      sh\n      -c\n      echo migrated 3 tables\n    State:          Waiting\n      Reason:       CrashLoopBackOff\n    Last State:     Terminated\n      Reason:       Completed\n      Exit Code:    0\n      Started:      Sat, 26 Dec 2026 03:26:30 +0000\n      Finished:     Sat, 26 Dec 2026 03:26:30 +0000\n    Ready:          False\n    Restart Count:  3\n    Environment:    <none>\n    Mounts:\n      /var/run/secrets/kubernetes.io/serviceaccount from kube-api-access-2wplb (ro)\nConditions:\n  Type                        Status\n  PodReadyToStartContainers   True \n  Initialized                 True \n  Ready                       False \n  ContainersReady             False \n  PodScheduled                True \nVolumes:\n  kube-api-access-2wplb:\n    Type:                    Projected (a volume that contains injected data from multiple sources)\n    TokenExpirationSeconds:  3607\n    ConfigMapName:           kube-root-ca.crt\n    Optional:                false\n    DownwardAPI:             true\nQoS Class:                   BestEffort\nNode-Selectors:              <none>\nTolerations:                 node.kubernetes.io/not-ready:NoExecute op=Exists for 300s\n                             node.kubernetes.io/unreachable:NoExecute op=Exists for 300s\nEvents:\n  Type     Reason     Age                From               Message\n  ----     ------     ----               ----               -------\n  Normal   Scheduled  61s                default-scheduler  Successfully assigned default/once to 5651164a982b\n  Normal   Pulled     17s (x4 over 61s)  kubelet            Container image \"busybox:1.36\" already present on machine\n  Normal   Created    17s (x4 over 61s)  kubelet            Created container: once\n  Normal   Started    17s (x4 over 61s)  kubelet            Started container once\n  Warning  BackOff    3s (x5 over 59s)   kubelet            Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "describe pod hog",
  "real": "Name:             hog\nNamespace:        default\nPriority:         0\nService Account:  default\nNode:             5651164a982b/172.17.0.2\nStart Time:       Sat, 26 Dec 2026 03:25:45 +0000\nLabels:           <none>\nAnnotations:      <none>\nStatus:           Running\nIP:               10.42.0.7\nIPs:\n  IP:  10.42.0.7\nContainers:\n  hog:\n    Container ID:  containerd://3ff5fef90df89127a3c9f1a64d9315eaebb9b1b67ec38b0c372640cfd99f7c38\n    Image:         ghcr.io/colinianking/stress-ng\n    Image ID:      ghcr.io/colinianking/stress-ng@sha256:14ba64942a09f23f5230ca3370dd5634d226e19947111653e9deebb963c09c02\n    Port:          <none>\n    Host Port:     <none>\n    Args:\n      --vm\n      1\n      --vm-bytes\n      250M\n    State:          Terminated\n      Reason:       OOMKilled\n      Exit Code:    137\n      Started:      Sat, 26 Dec 2026 03:26:40 +0000\n      Finished:     Sat, 26 Dec 2026 03:26:40 +0000\n    Last State:     Terminated\n      Reason:       OOMKilled\n      Exit Code:    137\n      Started:      Sat, 26 Dec 2026 03:26:10 +0000\n      Finished:     Sat, 26 Dec 2026 03:26:10 +0000\n    Ready:          False\n    Restart Count:  3\n    Limits:\n      memory:  100Mi\n    Requests:\n      memory:     100Mi\n    Environment:  <none>\n    Mounts:\n      /var/run/secrets/kubernetes.io/serviceaccount from kube-api-access-5j4w6 (ro)\nConditions:\n  Type                        Status\n  PodReadyToStartContainers   True \n  Initialized                 True \n  Ready                       False \n  ContainersReady             False \n  PodScheduled                True \nVolumes:\n  kube-api-access-5j4w6:\n    Type:                    Projected (a volume that contains injected data from multiple sources)\n    TokenExpirationSeconds:  3607\n    ConfigMapName:           kube-root-ca.crt\n    Optional:                false\n    DownwardAPI:             true\nQoS Class:                   Burstable\nNode-Selectors:              <none>\nTolerations:                 node.kubernetes.io/not-ready:NoExecute op=Exists for 300s\n                             node.kubernetes.io/unreachable:NoExecute op=Exists for 300s\nEvents:\n  Type     Reason     Age               From               Message\n  ----     ------     ----              ----               -------\n  Normal   Scheduled  61s               default-scheduler  Successfully assigned default/hog to 5651164a982b\n  Normal   Pulling    61s               kubelet            Pulling image \"ghcr.io/colinianking/stress-ng\"\n  Normal   Pulled     55s               kubelet            Successfully pulled image \"ghcr.io/colinianking/stress-ng\" in 5.546s (5.546s including waiting). Image size: 54542606 bytes.\n  Normal   Created    7s (x4 over 55s)  kubelet            Created container: hog\n  Normal   Started    7s (x4 over 55s)  kubelet            Started container hog\n  Normal   Pulled     7s (x3 over 51s)  kubelet            Container image \"ghcr.io/colinianking/stress-ng\" already present on machine\n  Warning  BackOff    6s (x4 over 50s)  kubelet            Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "describe pod job2",
  "real": "Name:             job2\nNamespace:        default\nPriority:         0\nService Account:  default\nNode:             5651164a982b/172.17.0.2\nStart Time:       Sat, 26 Dec 2026 03:25:46 +0000\nLabels:           run=job2\nAnnotations:      <none>\nStatus:           Failed\nIP:               10.42.0.9\nIPs:\n  IP:  10.42.0.9\nContainers:\n  job2:\n    Container ID:  containerd://d3139f5e65d1549d071956d4c525aa49574ad5f81905a7c554831605e46b00d2\n    Image:         busybox:1.36\n    Image ID:      docker.io/library/busybox@sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662\n    Port:          <none>\n    Host Port:     <none>\n    Args:\n      sh\n      -c\n      echo migration failed; exit 2\n    State:          Terminated\n      Reason:       Error\n      Exit Code:    2\n      Started:      Sat, 26 Dec 2026 03:25:47 +0000\n      Finished:     Sat, 26 Dec 2026 03:25:47 +0000\n    Ready:          False\n    Restart Count:  0\n    Environment:    <none>\n    Mounts:\n      /var/run/secrets/kubernetes.io/serviceaccount from kube-api-access-tt4g4 (ro)\nConditions:\n  Type                        Status\n  PodReadyToStartContainers   False \n  Initialized                 True \n  Ready                       False \n  ContainersReady             False \n  PodScheduled                True \nVolumes:\n  kube-api-access-tt4g4:\n    Type:                    Projected (a volume that contains injected data from multiple sources)\n    TokenExpirationSeconds:  3607\n    ConfigMapName:           kube-root-ca.crt\n    Optional:                false\n    DownwardAPI:             true\nQoS Class:                   BestEffort\nNode-Selectors:              <none>\nTolerations:                 node.kubernetes.io/not-ready:NoExecute op=Exists for 300s\n                             node.kubernetes.io/unreachable:NoExecute op=Exists for 300s\nEvents:\n  Type    Reason     Age   From               Message\n  ----    ------     ----  ----               -------\n  Normal  Scheduled  61s   default-scheduler  Successfully assigned default/job2 to 5651164a982b\n  Normal  Pulled     60s   kubelet            Container image \"busybox:1.36\" already present on machine\n  Normal  Created    60s   kubelet            Created container: job2\n  Normal  Started    60s   kubelet            Started container job2",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs once --previous",
  "real": "migrated 3 tables",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs hog --previous",
  "real": "unable to retrieve container logs for containerd://81d46c87ccf2d130a7280fcfbb54ef533ad542ee98c12da489186d5bce399eaa",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs job1",
  "real": "migrated 3 tables",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs job2",
  "real": "migration failed",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs job1 --previous",
  "real": "Error from server (BadRequest): previous terminated container \"job1\" in pod \"job1\" not found",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "get pod hog -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'",
  "real": "OOMKilled",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod once -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'",
  "real": "Completed",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod job2 -o jsonpath='{.status.containerStatuses[0].state.terminated.exitCode}'",
  "real": "2",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod job2 -o jsonpath='{.status.phase}'",
  "real": "Failed",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod job1 -o jsonpath='{.status.phase}'",
  "real": "Succeeded",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "delete pod api once hog job1 job2 job3 --wait=false",
  "real": "pod \"api\" deleted from default namespace\npod \"once\" deleted from default namespace\npod \"hog\" deleted from default namespace\npod \"job1\" deleted from default namespace\npod \"job2\" deleted from default namespace\npod \"job3\" deleted from default namespace",
  "rc": 0
 },
 {
  "wait": 35000
 },
 {
  "file": "probe.yaml",
  "text": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: web\nspec:\n  containers:\n  - name: web\n    image: nginx:1.27\n    livenessProbe:\n      httpGet:\n        path: /\n        port: 8080\n      periodSeconds: 5\n      failureThreshold: 3\n"
 },
 {
  "tool": "kubectl",
  "line": "apply -f api.yaml",
  "real": "pod/api created",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "apply -f probe.yaml",
  "real": "pod/web created",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "run bad --image=nginx:1.2.3",
  "real": "pod/bad created",
  "rc": 0
 },
 {
  "wait": 60000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME   READY   STATUS             RESTARTS      AGE\napi    0/1     CrashLoopBackOff   3 (17s ago)   61s\nbad    0/1     ErrImagePull       0             60s\nweb    1/1     Running            3 (10s ago)   60s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events",
  "real": "LAST SEEN   TYPE      REASON                           OBJECT              MESSAGE\n6m43s       Normal    CertificateExpirationOK          node/5651164a982b   Node and Certificate Authority certificates managed by k3s are OK\n6m43s       Normal    Starting                         node/5651164a982b   Starting kubelet.\n6m43s       Normal    NodeHasSufficientMemory          node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientMemory\n6m43s       Normal    NodeHasNoDiskPressure            node/5651164a982b   Node 5651164a982b status is now: NodeHasNoDiskPressure\n6m43s       Normal    NodeHasSufficientPID             node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientPID\n6m43s       Normal    NodeAllocatableEnforced          node/5651164a982b   Updated Node Allocatable limit across pods\n6m42s       Normal    NodeReady                        node/5651164a982b   Node 5651164a982b status is now: NodeReady\n6m41s       Normal    Starting                         node/5651164a982b   \n6m40s       Normal    NodePasswordValidationComplete   node/5651164a982b   Deferred node password secret validation complete\n6m37s       Normal    RegisteredNode                   node/5651164a982b   Node 5651164a982b event: Registered Node 5651164a982b in Controller\n6m36s       Normal    Synced                           node/5651164a982b   Node synced successfully\n6m26s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n6m25s       Normal    Pulling                          pod/api             Pulling image \"busybox:1.36\"\n6m23s       Normal    Pulled                           pod/api             Successfully pulled image \"busybox:1.36\" in 2.164s (2.164s including waiting). Image size: 1906887 bytes.\n3m40s       Normal    Created                          pod/api             Created container: api\n3m40s       Normal    Started                          pod/api             Started container api\n3m40s       Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n3m27s       Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n3m21s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n3m21s       Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n3m21s       Normal    Created                          pod/api             Created container: api\n3m21s       Normal    Started                          pod/api             Started container api\n3m16s       Normal    Killing                          pod/api             Stopping container api\n2m40s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n118s        Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n118s        Normal    Created                          pod/api             Created container: api\n118s        Normal    Started                          pod/api             Started container api\n102s        Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n60s         Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n17s         Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n17s         Normal    Created                          pod/api             Created container: api\n17s         Normal    Started                          pod/api             Started container api\n2s          Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n60s         Normal    Scheduled                        pod/bad             Successfully assigned default/bad to 5651164a982b\n24s         Normal    Pulling                          pod/bad             Pulling image \"nginx:1.2.3\"\n23s         Warning   Failed                           pod/bad             Failed to pull image \"nginx:1.2.3\": rpc error: code = NotFound desc = failed to pull and unpack image \"docker.io/library/nginx:1.2.3\": failed to resolve reference \"docker.io/library/nginx:1.2.3\": docker.io/library/nginx:1.2.3: not found\n23s         Warning   Failed                           pod/bad             Error: ErrImagePull\n9s          Normal    BackOff                          pod/bad             Back-off pulling image \"nginx:1.2.3\"\n9s          Warning   Failed                           pod/bad             Error: ImagePullBackOff\n2m39s       Normal    Scheduled                        pod/hog             Successfully assigned default/hog to 5651164a982b\n2m39s       Normal    Pulling                          pod/hog             Pulling image \"ghcr.io/colinianking/stress-ng\"\n2m33s       Normal    Pulled                           pod/hog             Successfully pulled image \"ghcr.io/colinianking/stress-ng\" in 5.546s (5.546s including waiting). Image size: 54542606 bytes.\n105s        Normal    Created                          pod/hog             Created container: hog\n105s        Normal    Started                          pod/hog             Started container hog\n105s        Normal    Pulled                           pod/hog             Container image \"ghcr.io/colinianking/stress-ng\" already present on machine\n104s        Warning   BackOff                          pod/hog             Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n2m39s       Normal    Scheduled                        pod/job1            Successfully assigned default/job1 to 5651164a982b\n2m39s       Normal    Pulled                           pod/job1            Container image \"busybox:1.36\" already present on machine\n2m38s       Normal    Created                          pod/job1            Created container: job1\n2m38s       Normal    Started                          pod/job1            Started container job1\n2m39s       Normal    Scheduled                        pod/job2            Successfully assigned default/job2 to 5651164a982b\n2m38s       Normal    Pulled                           pod/job2            Container image \"busybox:1.36\" already present on machine\n2m38s       Normal    Created                          pod/job2            Created container: job2\n2m38s       Normal    Started                          pod/job2            Started container job2\n2m39s       Normal    Scheduled                        pod/job3            Successfully assigned default/job3 to 5651164a982b\n2m38s       Normal    Pulled                           pod/job3            Container image \"busybox:1.36\" already present on machine\n2m38s       Normal    Created                          pod/job3            Created container: job3\n2m38s       Normal    Started                          pod/job3            Started container job3\n2m40s       Normal    Scheduled                        pod/once            Successfully assigned default/once to 5651164a982b\n115s        Normal    Pulled                           pod/once            Container image \"busybox:1.36\" already present on machine\n115s        Normal    Created                          pod/once            Created container: once\n115s        Normal    Started                          pod/once            Started container once\n101s        Warning   BackOff                          pod/once            Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)\n60s         Normal    Scheduled                        pod/web             Successfully assigned default/web to 5651164a982b\n59s         Normal    Pulling                          pod/web             Pulling image \"nginx:1.27\"\n53s         Normal    Pulled                           pod/web             Successfully pulled image \"nginx:1.27\" in 6.302s (6.302s including waiting). Image size: 68857691 bytes.\n10s         Normal    Created                          pod/web             Created container: web\n10s         Normal    Started                          pod/web             Started container web\n0s          Warning   Unhealthy                        pod/web             Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused\n10s         Normal    Killing                          pod/web             Container web failed liveness probe, will be restarted\n10s         Normal    Pulled                           pod/web             Container image \"nginx:1.27\" already present on machine",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events --field-selector type=Warning",
  "real": "LAST SEEN   TYPE      REASON      OBJECT     MESSAGE\n3m27s       Warning   BackOff     pod/api    Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n102s        Warning   BackOff     pod/api    Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n2s          Warning   BackOff     pod/api    Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n23s         Warning   Failed      pod/bad    Failed to pull image \"nginx:1.2.3\": rpc error: code = NotFound desc = failed to pull and unpack image \"docker.io/library/nginx:1.2.3\": failed to resolve reference \"docker.io/library/nginx:1.2.3\": docker.io/library/nginx:1.2.3: not found\n23s         Warning   Failed      pod/bad    Error: ErrImagePull\n9s          Warning   Failed      pod/bad    Error: ImagePullBackOff\n104s        Warning   BackOff     pod/hog    Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n101s        Warning   BackOff     pod/once   Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)\n0s          Warning   Unhealthy   pod/web    Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events --field-selector involvedObject.name=web",
  "real": "LAST SEEN   TYPE      REASON      OBJECT    MESSAGE\n60s         Normal    Scheduled   pod/web   Successfully assigned default/web to 5651164a982b\n60s         Normal    Pulling     pod/web   Pulling image \"nginx:1.27\"\n54s         Normal    Pulled      pod/web   Successfully pulled image \"nginx:1.27\" in 6.302s (6.302s including waiting). Image size: 68857691 bytes.\n11s         Normal    Created     pod/web   Created container: web\n11s         Normal    Started     pod/web   Started container web\n1s          Warning   Unhealthy   pod/web   Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused\n11s         Normal    Killing     pod/web   Container web failed liveness probe, will be restarted\n11s         Normal    Pulled      pod/web   Container image \"nginx:1.27\" already present on machine",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events --field-selector involvedObject.name=web,type=Warning",
  "real": "LAST SEEN   TYPE      REASON      OBJECT    MESSAGE\n1s          Warning   Unhealthy   pod/web   Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events --field-selector reason=BackOff",
  "real": "LAST SEEN   TYPE      REASON    OBJECT     MESSAGE\n3m28s       Warning   BackOff   pod/api    Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n103s        Warning   BackOff   pod/api    Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n3s          Warning   BackOff   pod/api    Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n10s         Normal    BackOff   pod/bad    Back-off pulling image \"nginx:1.2.3\"\n105s        Warning   BackOff   pod/hog    Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n102s        Warning   BackOff   pod/once   Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events --sort-by=.lastTimestamp",
  "real": "LAST SEEN   TYPE      REASON                           OBJECT              MESSAGE\n2m40s       Normal    Scheduled                        pod/job2            Successfully assigned default/job2 to 5651164a982b\n61s         Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n3m22s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n61s         Normal    Scheduled                        pod/bad             Successfully assigned default/bad to 5651164a982b\n61s         Normal    Scheduled                        pod/web             Successfully assigned default/web to 5651164a982b\n2m41s       Normal    Scheduled                        pod/once            Successfully assigned default/once to 5651164a982b\n2m39s       Normal    Scheduled                        pod/job3            Successfully assigned default/job3 to 5651164a982b\n6m42s       Normal    Starting                         node/5651164a982b   \n2m40s       Normal    Scheduled                        pod/hog             Successfully assigned default/hog to 5651164a982b\n2m40s       Normal    Scheduled                        pod/job1            Successfully assigned default/job1 to 5651164a982b\n2m41s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n6m27s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n6m44s       Normal    NodeHasNoDiskPressure            node/5651164a982b   Node 5651164a982b status is now: NodeHasNoDiskPressure\n6m44s       Normal    Starting                         node/5651164a982b   Starting kubelet.\n6m44s       Normal    CertificateExpirationOK          node/5651164a982b   Node and Certificate Authority certificates managed by k3s are OK\n6m44s       Normal    NodeAllocatableEnforced          node/5651164a982b   Updated Node Allocatable limit across pods\n6m44s       Normal    NodeHasSufficientPID             node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientPID\n6m44s       Normal    NodeHasSufficientMemory          node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientMemory\n6m43s       Normal    NodeReady                        node/5651164a982b   Node 5651164a982b status is now: NodeReady\n6m41s       Normal    NodePasswordValidationComplete   node/5651164a982b   Deferred node password secret validation complete\n6m38s       Normal    RegisteredNode                   node/5651164a982b   Node 5651164a982b event: Registered Node 5651164a982b in Controller\n6m37s       Normal    Synced                           node/5651164a982b   Node synced successfully\n6m26s       Normal    Pulling                          pod/api             Pulling image \"busybox:1.36\"\n6m24s       Normal    Pulled                           pod/api             Successfully pulled image \"busybox:1.36\" in 2.164s (2.164s including waiting). Image size: 1906887 bytes.\n3m41s       Normal    Started                          pod/api             Started container api\n3m41s       Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n3m41s       Normal    Created                          pod/api             Created container: api\n3m28s       Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n3m22s       Normal    Created                          pod/api             Created container: api\n3m22s       Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n3m22s       Normal    Started                          pod/api             Started container api\n3m17s       Normal    Killing                          pod/api             Stopping container api\n2m40s       Normal    Pulled                           pod/job1            Container image \"busybox:1.36\" already present on machine\n2m40s       Normal    Pulling                          pod/hog             Pulling image \"ghcr.io/colinianking/stress-ng\"\n2m39s       Normal    Pulled                           pod/job2            Container image \"busybox:1.36\" already present on machine\n2m39s       Normal    Started                          pod/job3            Started container job3\n2m39s       Normal    Created                          pod/job1            Created container: job1\n2m39s       Normal    Created                          pod/job2            Created container: job2\n2m39s       Normal    Started                          pod/job2            Started container job2\n2m39s       Normal    Pulled                           pod/job3            Container image \"busybox:1.36\" already present on machine\n2m39s       Normal    Created                          pod/job3            Created container: job3\n2m39s       Normal    Started                          pod/job1            Started container job1\n2m34s       Normal    Pulled                           pod/hog             Successfully pulled image \"ghcr.io/colinianking/stress-ng\" in 5.546s (5.546s including waiting). Image size: 54542606 bytes.\n119s        Normal    Created                          pod/api             Created container: api\n119s        Normal    Started                          pod/api             Started container api\n119s        Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n116s        Normal    Pulled                           pod/once            Container image \"busybox:1.36\" already present on machine\n116s        Normal    Created                          pod/once            Created container: once\n116s        Normal    Started                          pod/once            Started container once\n106s        Normal    Pulled                           pod/hog             Container image \"ghcr.io/colinianking/stress-ng\" already present on machine\n106s        Normal    Started                          pod/hog             Started container hog\n106s        Normal    Created                          pod/hog             Created container: hog\n105s        Warning   BackOff                          pod/hog             Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n103s        Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n102s        Warning   BackOff                          pod/once            Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)\n60s         Normal    Pulling                          pod/web             Pulling image \"nginx:1.27\"\n54s         Normal    Pulled                           pod/web             Successfully pulled image \"nginx:1.27\" in 6.302s (6.302s including waiting). Image size: 68857691 bytes.\n25s         Normal    Pulling                          pod/bad             Pulling image \"nginx:1.2.3\"\n24s         Warning   Failed                           pod/bad             Failed to pull image \"nginx:1.2.3\": rpc error: code = NotFound desc = failed to pull and unpack image \"docker.io/library/nginx:1.2.3\": failed to resolve reference \"docker.io/library/nginx:1.2.3\": docker.io/library/nginx:1.2.3: not found\n24s         Warning   Failed                           pod/bad             Error: ErrImagePull\n18s         Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n18s         Normal    Started                          pod/api             Started container api\n18s         Normal    Created                          pod/api             Created container: api\n11s         Normal    Created                          pod/web             Created container: web\n11s         Normal    Started                          pod/web             Started container web\n11s         Normal    Killing                          pod/web             Container web failed liveness probe, will be restarted\n11s         Normal    Pulled                           pod/web             Container image \"nginx:1.27\" already present on machine\n10s         Warning   Failed                           pod/bad             Error: ImagePullBackOff\n10s         Normal    BackOff                          pod/bad             Back-off pulling image \"nginx:1.2.3\"\n3s          Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n1s          Warning   Unhealthy                        pod/web             Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events --sort-by=.metadata.creationTimestamp",
  "real": "LAST SEEN   TYPE      REASON                           OBJECT              MESSAGE\n6m44s       Normal    CertificateExpirationOK          node/5651164a982b   Node and Certificate Authority certificates managed by k3s are OK\n6m44s       Normal    Starting                         node/5651164a982b   Starting kubelet.\n6m44s       Normal    NodeHasSufficientMemory          node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientMemory\n6m44s       Normal    NodeHasNoDiskPressure            node/5651164a982b   Node 5651164a982b status is now: NodeHasNoDiskPressure\n6m44s       Normal    NodeHasSufficientPID             node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientPID\n6m44s       Normal    NodeAllocatableEnforced          node/5651164a982b   Updated Node Allocatable limit across pods\n6m43s       Normal    NodeReady                        node/5651164a982b   Node 5651164a982b status is now: NodeReady\n6m42s       Normal    Starting                         node/5651164a982b   \n6m41s       Normal    NodePasswordValidationComplete   node/5651164a982b   Deferred node password secret validation complete\n6m38s       Normal    RegisteredNode                   node/5651164a982b   Node 5651164a982b event: Registered Node 5651164a982b in Controller\n6m37s       Normal    Synced                           node/5651164a982b   Node synced successfully\n6m27s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n6m26s       Normal    Pulling                          pod/api             Pulling image \"busybox:1.36\"\n6m24s       Normal    Pulled                           pod/api             Successfully pulled image \"busybox:1.36\" in 2.164s (2.164s including waiting). Image size: 1906887 bytes.\n3m41s       Normal    Created                          pod/api             Created container: api\n3m41s       Normal    Started                          pod/api             Started container api\n3m41s       Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n3m28s       Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n3m22s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n3m22s       Normal    Created                          pod/api             Created container: api\n3m22s       Normal    Started                          pod/api             Started container api\n3m22s       Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n3m17s       Normal    Killing                          pod/api             Stopping container api\n2m41s       Normal    Scheduled                        pod/once            Successfully assigned default/once to 5651164a982b\n2m41s       Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n119s        Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n119s        Normal    Created                          pod/api             Created container: api\n2m40s       Normal    Scheduled                        pod/hog             Successfully assigned default/hog to 5651164a982b\n116s        Normal    Started                          pod/once            Started container once\n116s        Normal    Pulled                           pod/once            Container image \"busybox:1.36\" already present on machine\n116s        Normal    Created                          pod/once            Created container: once\n2m40s       Normal    Scheduled                        pod/job3            Successfully assigned default/job3 to 5651164a982b\n119s        Normal    Started                          pod/api             Started container api\n2m40s       Normal    Scheduled                        pod/job2            Successfully assigned default/job2 to 5651164a982b\n2m40s       Normal    Pulled                           pod/job1            Container image \"busybox:1.36\" already present on machine\n2m40s       Normal    Scheduled                        pod/job1            Successfully assigned default/job1 to 5651164a982b\n2m40s       Normal    Pulling                          pod/hog             Pulling image \"ghcr.io/colinianking/stress-ng\"\n2m39s       Normal    Pulled                           pod/job2            Container image \"busybox:1.36\" already present on machine\n2m39s       Normal    Started                          pod/job3            Started container job3\n2m39s       Normal    Started                          pod/job2            Started container job2\n2m39s       Normal    Created                          pod/job2            Created container: job2\n2m39s       Normal    Pulled                           pod/job3            Container image \"busybox:1.36\" already present on machine\n2m39s       Normal    Created                          pod/job3            Created container: job3\n2m39s       Normal    Started                          pod/job1            Started container job1\n2m39s       Normal    Created                          pod/job1            Created container: job1\n102s        Warning   BackOff                          pod/once            Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)\n103s        Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n2m34s       Normal    Pulled                           pod/hog             Successfully pulled image \"ghcr.io/colinianking/stress-ng\" in 5.546s (5.546s including waiting). Image size: 54542606 bytes.\n106s        Normal    Started                          pod/hog             Started container hog\n106s        Normal    Created                          pod/hog             Created container: hog\n106s        Normal    Pulled                           pod/hog             Container image \"ghcr.io/colinianking/stress-ng\" already present on machine\n105s        Warning   BackOff                          pod/hog             Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n61s         Normal    Scheduled                        pod/api             Successfully assigned default/api to 5651164a982b\n18s         Normal    Started                          pod/api             Started container api\n61s         Normal    Scheduled                        pod/web             Successfully assigned default/web to 5651164a982b\n61s         Normal    Scheduled                        pod/bad             Successfully assigned default/bad to 5651164a982b\n18s         Normal    Created                          pod/api             Created container: api\n18s         Normal    Pulled                           pod/api             Container image \"busybox:1.36\" already present on machine\n60s         Normal    Pulling                          pod/web             Pulling image \"nginx:1.27\"\n25s         Normal    Pulling                          pod/bad             Pulling image \"nginx:1.2.3\"\n24s         Warning   Failed                           pod/bad             Failed to pull image \"nginx:1.2.3\": rpc error: code = NotFound desc = failed to pull and unpack image \"docker.io/library/nginx:1.2.3\": failed to resolve reference \"docker.io/library/nginx:1.2.3\": docker.io/library/nginx:1.2.3: not found\n24s         Warning   Failed                           pod/bad             Error: ErrImagePull\n10s         Normal    BackOff                          pod/bad             Back-off pulling image \"nginx:1.2.3\"\n10s         Warning   Failed                           pod/bad             Error: ImagePullBackOff\n3s          Warning   BackOff                          pod/api             Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n54s         Normal    Pulled                           pod/web             Successfully pulled image \"nginx:1.27\" in 6.302s (6.302s including waiting). Image size: 68857691 bytes.\n11s         Normal    Created                          pod/web             Created container: web\n11s         Normal    Started                          pod/web             Started container web\n1s          Warning   Unhealthy                        pod/web             Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused\n11s         Normal    Killing                          pod/web             Container web failed liveness probe, will be restarted\n11s         Normal    Pulled                           pod/web             Container image \"nginx:1.27\" already present on machine",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get events -o custom-columns=REASON:.reason,COUNT:.count,OBJECT:.involvedObject.name",
  "real": "REASON                           COUNT    OBJECT\nCertificateExpirationOK          1        5651164a982b\nStarting                         1        5651164a982b\nNodeHasSufficientMemory          3        5651164a982b\nNodeHasNoDiskPressure            3        5651164a982b\nNodeHasSufficientPID             3        5651164a982b\nNodeAllocatableEnforced          1        5651164a982b\nNodeReady                        1        5651164a982b\nStarting                         <none>   5651164a982b\nNodePasswordValidationComplete   1        5651164a982b\nRegisteredNode                   1        5651164a982b\nSynced                           1        5651164a982b\nScheduled                        <none>   api\nPulling                          1        api\nPulled                           1        api\nCreated                          6        api\nStarted                          6        api\nPulled                           5        api\nBackOff                          15       api\nScheduled                        <none>   api\nPulled                           1        api\nCreated                          1        api\nStarted                          1        api\nKilling                          1        api\nScheduled                        <none>   api\nPulled                           4        api\nCreated                          4        api\nStarted                          4        api\nBackOff                          5        api\nScheduled                        <none>   api\nPulled                           4        api\nCreated                          4        api\nStarted                          4        api\nBackOff                          5        api\nScheduled                        <none>   bad\nPulling                          3        bad\nFailed                           3        bad\nFailed                           3        bad\nBackOff                          3        bad\nFailed                           3        bad\nScheduled                        <none>   hog\nPulling                          1        hog\nPulled                           1        hog\nCreated                          4        hog\nStarted                          4        hog\nPulled                           3        hog\nBackOff                          4        hog\nScheduled                        <none>   job1\nPulled                           1        job1\nCreated                          1        job1\nStarted                          1        job1\nScheduled                        <none>   job2\nPulled                           1        job2\nCreated                          1        job2\nStarted                          1        job2\nScheduled                        <none>   job3\nPulled                           1        job3\nCreated                          1        job3\nStarted                          1        job3\nScheduled                        <none>   once\nPulled                           4        once\nCreated                          4        once\nStarted                          4        once\nBackOff                          5        once\nScheduled                        <none>   web\nPulling                          1        web\nPulled                           1        web\nCreated                          4        web\nStarted                          4        web\nUnhealthy                        11       web\nKilling                          3        web\nPulled                           3        web",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "events",
  "real": "LAST SEEN                TYPE      REASON                           OBJECT              MESSAGE\n6m45s                    Normal    CertificateExpirationOK          Node/5651164a982b   Node and Certificate Authority certificates managed by k3s are OK\n6m45s                    Normal    Starting                         Node/5651164a982b   Starting kubelet.\n6m45s (x3 over 6m45s)    Normal    NodeHasSufficientMemory          Node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientMemory\n6m45s (x3 over 6m45s)    Normal    NodeHasNoDiskPressure            Node/5651164a982b   Node 5651164a982b status is now: NodeHasNoDiskPressure\n6m45s (x3 over 6m45s)    Normal    NodeHasSufficientPID             Node/5651164a982b   Node 5651164a982b status is now: NodeHasSufficientPID\n6m45s                    Normal    NodeAllocatableEnforced          Node/5651164a982b   Updated Node Allocatable limit across pods\n6m44s                    Normal    NodeReady                        Node/5651164a982b   Node 5651164a982b status is now: NodeReady\n6m43s                    Normal    Starting                         Node/5651164a982b   \n6m42s                    Normal    NodePasswordValidationComplete   Node/5651164a982b   Deferred node password secret validation complete\n6m39s                    Normal    RegisteredNode                   Node/5651164a982b   Node 5651164a982b event: Registered Node 5651164a982b in Controller\n6m38s                    Normal    Synced                           Node/5651164a982b   Node synced successfully\n6m27s                    Normal    Scheduled                        Pod/api             Successfully assigned default/api to 5651164a982b\n6m27s                    Normal    Pulling                          Pod/api             Pulling image \"busybox:1.36\"\n6m25s                    Normal    Pulled                           Pod/api             Successfully pulled image \"busybox:1.36\" in 2.164s (2.164s including waiting). Image size: 1906887 bytes.\n3m42s (x6 over 6m25s)    Normal    Created                          Pod/api             Created container: api\n3m42s (x6 over 6m25s)    Normal    Started                          Pod/api             Started container api\n3m42s (x5 over 6m24s)    Normal    Pulled                           Pod/api             Container image \"busybox:1.36\" already present on machine\n3m29s (x15 over 6m23s)   Warning   BackOff                          Pod/api             Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n3m23s                    Normal    Pulled                           Pod/api             Container image \"busybox:1.36\" already present on machine\n3m23s                    Normal    Created                          Pod/api             Created container: api\n3m23s                    Normal    Started                          Pod/api             Started container api\n3m22s                    Normal    Scheduled                        Pod/api             Successfully assigned default/api to 5651164a982b\n3m18s                    Normal    Killing                          Pod/api             Stopping container api\n2m41s                    Normal    Scheduled                        Pod/api             Successfully assigned default/api to 5651164a982b\n2m41s                    Normal    Scheduled                        Pod/once            Successfully assigned default/once to 5651164a982b\n2m41s                    Normal    Scheduled                        Pod/hog             Successfully assigned default/hog to 5651164a982b\n2m41s                    Normal    Pulled                           Pod/job1            Container image \"busybox:1.36\" already present on machine\n2m41s                    Normal    Pulling                          Pod/hog             Pulling image \"ghcr.io/colinianking/stress-ng\"\n2m40s                    Normal    Scheduled                        Pod/job1            Successfully assigned default/job1 to 5651164a982b\n2m40s                    Normal    Scheduled                        Pod/job2            Successfully assigned default/job2 to 5651164a982b\n2m40s                    Normal    Scheduled                        Pod/job3            Successfully assigned default/job3 to 5651164a982b\n2m40s                    Normal    Pulled                           Pod/job2            Container image \"busybox:1.36\" already present on machine\n2m40s                    Normal    Created                          Pod/job1            Created container: job1\n2m40s                    Normal    Started                          Pod/job3            Started container job3\n2m40s                    Normal    Created                          Pod/job3            Created container: job3\n2m40s                    Normal    Pulled                           Pod/job3            Container image \"busybox:1.36\" already present on machine\n2m40s                    Normal    Started                          Pod/job2            Started container job2\n2m40s                    Normal    Created                          Pod/job2            Created container: job2\n2m40s                    Normal    Started                          Pod/job1            Started container job1\n2m35s                    Normal    Pulled                           Pod/hog             Successfully pulled image \"ghcr.io/colinianking/stress-ng\" in 5.546s (5.546s including waiting). Image size: 54542606 bytes.\n2m (x4 over 2m42s)       Normal    Pulled                           Pod/api             Container image \"busybox:1.36\" already present on machine\n2m (x4 over 2m42s)       Normal    Created                          Pod/api             Created container: api\n2m (x4 over 2m41s)       Normal    Started                          Pod/api             Started container api\n117s (x4 over 2m41s)     Normal    Pulled                           Pod/once            Container image \"busybox:1.36\" already present on machine\n117s (x4 over 2m41s)     Normal    Created                          Pod/once            Created container: once\n117s (x4 over 2m41s)     Normal    Started                          Pod/once            Started container once\n107s (x3 over 2m31s)     Normal    Pulled                           Pod/hog             Container image \"ghcr.io/colinianking/stress-ng\" already present on machine\n107s (x4 over 2m35s)     Normal    Started                          Pod/hog             Started container hog\n107s (x4 over 2m35s)     Normal    Created                          Pod/hog             Created container: hog\n106s (x4 over 2m30s)     Warning   BackOff                          Pod/hog             Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n104s (x5 over 2m39s)     Warning   BackOff                          Pod/api             Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n103s (x5 over 2m39s)     Warning   BackOff                          Pod/once            Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)\n62s                      Normal    Scheduled                        Pod/api             Successfully assigned default/api to 5651164a982b\n61s                      Normal    Scheduled                        Pod/web             Successfully assigned default/web to 5651164a982b\n61s                      Normal    Scheduled                        Pod/bad             Successfully assigned default/bad to 5651164a982b\n61s                      Normal    Pulling                          Pod/web             Pulling image \"nginx:1.27\"\n55s                      Normal    Pulled                           Pod/web             Successfully pulled image \"nginx:1.27\" in 6.302s (6.302s including waiting). Image size: 68857691 bytes.\n26s (x3 over 61s)        Normal    Pulling                          Pod/bad             Pulling image \"nginx:1.2.3\"\n25s (x3 over 61s)        Warning   Failed                           Pod/bad             Failed to pull image \"nginx:1.2.3\": rpc error: code = NotFound desc = failed to pull and unpack image \"docker.io/library/nginx:1.2.3\": failed to resolve reference \"docker.io/library/nginx:1.2.3\": docker.io/library/nginx:1.2.3: not found\n25s (x3 over 61s)        Warning   Failed                           Pod/bad             Error: ErrImagePull\n19s (x4 over 62s)        Normal    Created                          Pod/api             Created container: api\n19s (x4 over 62s)        Normal    Started                          Pod/api             Started container api\n19s (x4 over 62s)        Normal    Pulled                           Pod/api             Container image \"busybox:1.36\" already present on machine\n12s (x4 over 55s)        Normal    Created                          Pod/web             Created container: web\n12s (x4 over 55s)        Normal    Started                          Pod/web             Started container web\n12s (x3 over 42s)        Normal    Killing                          Pod/web             Container web failed liveness probe, will be restarted\n12s (x3 over 42s)        Normal    Pulled                           Pod/web             Container image \"nginx:1.27\" already present on machine\n11s (x3 over 60s)        Normal    BackOff                          Pod/bad             Back-off pulling image \"nginx:1.2.3\"\n11s (x3 over 60s)        Warning   Failed                           Pod/bad             Error: ImagePullBackOff\n4s (x5 over 60s)         Warning   BackOff                          Pod/api             Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n2s (x11 over 52s)        Warning   Unhealthy                        Pod/web             Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "events --for pod/web",
  "real": "LAST SEEN           TYPE      REASON      OBJECT    MESSAGE\n62s                 Normal    Scheduled   Pod/web   Successfully assigned default/web to 5651164a982b\n61s                 Normal    Pulling     Pod/web   Pulling image \"nginx:1.27\"\n55s                 Normal    Pulled      Pod/web   Successfully pulled image \"nginx:1.27\" in 6.302s (6.302s including waiting). Image size: 68857691 bytes.\n12s (x4 over 55s)   Normal    Created     Pod/web   Created container: web\n12s (x4 over 55s)   Normal    Started     Pod/web   Started container web\n12s (x3 over 42s)   Normal    Killing     Pod/web   Container web failed liveness probe, will be restarted\n12s (x3 over 42s)   Normal    Pulled      Pod/web   Container image \"nginx:1.27\" already present on machine\n2s (x11 over 52s)   Warning   Unhealthy   Pod/web   Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "events --for pod/api --types=Warning",
  "real": "LAST SEEN                TYPE      REASON    OBJECT    MESSAGE\n3m29s (x15 over 6m23s)   Warning   BackOff   Pod/api   Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n104s (x5 over 2m39s)     Warning   BackOff   Pod/api   Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n4s (x5 over 60s)         Warning   BackOff   Pod/api   Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "events --types=Warning",
  "real": "LAST SEEN                TYPE      REASON      OBJECT     MESSAGE\n3m29s (x15 over 6m23s)   Warning   BackOff     Pod/api    Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n106s (x4 over 2m30s)     Warning   BackOff     Pod/hog    Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n104s (x5 over 2m39s)     Warning   BackOff     Pod/api    Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n103s (x5 over 2m39s)     Warning   BackOff     Pod/once   Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)\n25s (x3 over 61s)        Warning   Failed      Pod/bad    Failed to pull image \"nginx:1.2.3\": rpc error: code = NotFound desc = failed to pull and unpack image \"docker.io/library/nginx:1.2.3\": failed to resolve reference \"docker.io/library/nginx:1.2.3\": docker.io/library/nginx:1.2.3: not found\n25s (x3 over 61s)        Warning   Failed      Pod/bad    Error: ErrImagePull\n11s (x3 over 60s)        Warning   Failed      Pod/bad    Error: ImagePullBackOff\n4s (x5 over 60s)         Warning   BackOff     Pod/api    Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n2s (x11 over 52s)        Warning   Unhealthy   Pod/web    Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "describe pod web",
  "real": "Name:             web\nNamespace:        default\nPriority:         0\nService Account:  default\nNode:             5651164a982b/172.17.0.2\nStart Time:       Sat, 26 Dec 2026 03:27:25 +0000\nLabels:           <none>\nAnnotations:      <none>\nStatus:           Running\nIP:               10.42.0.12\nIPs:\n  IP:  10.42.0.12\nContainers:\n  web:\n    Container ID:   containerd://52f1ba61d8f821b61598bce94b364286c000903627f2e1a34ee76dc0ba2028cc\n    Image:          nginx:1.27\n    Image ID:       docker.io/library/nginx@sha256:6784fb0834aa7dbbe12e3d7471e69c290df3e6ba810dc38b34ae33d3c1c05f7d\n    Port:           <none>\n    Host Port:      <none>\n    State:          Running\n      Started:      Sat, 26 Dec 2026 03:28:15 +0000\n    Last State:     Terminated\n      Reason:       Completed\n      Exit Code:    0\n      Started:      Sat, 26 Dec 2026 03:28:00 +0000\n      Finished:     Sat, 26 Dec 2026 03:28:15 +0000\n    Ready:          True\n    Restart Count:  3\n    Liveness:       http-get http://:8080/ delay=0s timeout=1s period=5s #success=1 #failure=3\n    Environment:    <none>\n    Mounts:\n      /var/run/secrets/kubernetes.io/serviceaccount from kube-api-access-c7dbr (ro)\nConditions:\n  Type                        Status\n  PodReadyToStartContainers   True \n  Initialized                 True \n  Ready                       True \n  ContainersReady             True \n  PodScheduled                True \nVolumes:\n  kube-api-access-c7dbr:\n    Type:                    Projected (a volume that contains injected data from multiple sources)\n    TokenExpirationSeconds:  3607\n    ConfigMapName:           kube-root-ca.crt\n    Optional:                false\n    DownwardAPI:             true\nQoS Class:                   BestEffort\nNode-Selectors:              <none>\nTolerations:                 node.kubernetes.io/not-ready:NoExecute op=Exists for 300s\n                             node.kubernetes.io/unreachable:NoExecute op=Exists for 300s\nEvents:\n  Type     Reason     Age                From               Message\n  ----     ------     ----               ----               -------\n  Normal   Scheduled  62s                default-scheduler  Successfully assigned default/web to 5651164a982b\n  Normal   Pulling    61s                kubelet            Pulling image \"nginx:1.27\"\n  Normal   Pulled     55s                kubelet            Successfully pulled image \"nginx:1.27\" in 6.302s (6.302s including waiting). Image size: 68857691 bytes.\n  Normal   Created    12s (x4 over 55s)  kubelet            Created container: web\n  Normal   Started    12s (x4 over 55s)  kubelet            Started container web\n  Normal   Killing    12s (x3 over 42s)  kubelet            Container web failed liveness probe, will be restarted\n  Normal   Pulled     12s (x3 over 42s)  kubelet            Container image \"nginx:1.27\" already present on machine\n  Warning  Unhealthy  2s (x11 over 52s)  kubelet            Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs web --previous --tail=3",
  "real": "2026/12/26 03:28:15 [notice] 1#1: worker process 29 exited with code 0\n2026/12/26 03:28:15 [notice] 1#1: worker process 30 exited with code 0\n2026/12/26 03:28:15 [notice] 1#1: exit",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod web -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'",
  "real": "Completed",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pod web -o jsonpath='{.status.containerStatuses[0].lastState.terminated.exitCode}'",
  "real": "0",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "delete pod api web bad --wait=false",
  "real": "pod \"api\" deleted from default namespace\npod \"web\" deleted from default namespace\npod \"bad\" deleted from default namespace",
  "rc": 0
 },
 {
  "wait": 35000
 },
 {
  "tool": "kubectl",
  "line": "get events --field-selector involvedObject.name=api",
  "real": "LAST SEEN   TYPE      REASON      OBJECT    MESSAGE\n7m4s        Normal    Scheduled   pod/api   Successfully assigned default/api to 5651164a982b\n7m3s        Normal    Pulling     pod/api   Pulling image \"busybox:1.36\"\n7m1s        Normal    Pulled      pod/api   Successfully pulled image \"busybox:1.36\" in 2.164s (2.164s including waiting). Image size: 1906887 bytes.\n4m18s       Normal    Created     pod/api   Created container: api\n4m18s       Normal    Started     pod/api   Started container api\n4m18s       Normal    Pulled      pod/api   Container image \"busybox:1.36\" already present on machine\n4m5s        Warning   BackOff     pod/api   Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n3m59s       Normal    Scheduled   pod/api   Successfully assigned default/api to 5651164a982b\n3m59s       Normal    Pulled      pod/api   Container image \"busybox:1.36\" already present on machine\n3m59s       Normal    Created     pod/api   Created container: api\n3m59s       Normal    Started     pod/api   Started container api\n3m54s       Normal    Killing     pod/api   Stopping container api\n3m18s       Normal    Scheduled   pod/api   Successfully assigned default/api to 5651164a982b\n2m36s       Normal    Pulled      pod/api   Container image \"busybox:1.36\" already present on machine\n2m36s       Normal    Created     pod/api   Created container: api\n2m36s       Normal    Started     pod/api   Started container api\n2m20s       Warning   BackOff     pod/api   Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n98s         Normal    Scheduled   pod/api   Successfully assigned default/api to 5651164a982b\n55s         Normal    Pulled      pod/api   Container image \"busybox:1.36\" already present on machine\n55s         Normal    Created     pod/api   Created container: api\n55s         Normal    Started     pod/api   Started container api\n40s         Warning   BackOff     pod/api   Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)",
  "rc": 0
 },
 {
  "file": "deploy.yaml",
  "text": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n      - name: api\n        image: busybox:1.36\n        command: [\"sh\", \"-c\", \"echo api v1 ready; sleep 3600\"]\n"
 },
 {
  "file": "v2.yaml",
  "text": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n      - name: api\n        image: busybox:1.36\n        command: [\"sh\", \"-c\", \"echo api v2 starting; echo FATAL: config key payments.url missing; exit 1\"]\n"
 },
 {
  "tool": "kubectl",
  "line": "apply -f deploy.yaml",
  "real": "deployment.apps/api created",
  "rc": 0
 },
 {
  "wait": 20000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME                   READY   STATUS    RESTARTS   AGE\napi-59bbddbfd6-mjf4k   1/1     Running   0          20s\napi-59bbddbfd6-s62fc   1/1     Running   0          20s\napi-59bbddbfd6-sj647   1/1     Running   0          20s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "apply -f v2.yaml",
  "real": "deployment.apps/api configured",
  "rc": 0
 },
 {
  "wait": 60000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME                   READY   STATUS             RESTARTS      AGE\napi-55b9c6bb6b-tns6p   0/1     CrashLoopBackOff   3 (18s ago)   60s\napi-59bbddbfd6-mjf4k   1/1     Running            0             80s\napi-59bbddbfd6-s62fc   1/1     Running            0             80s\napi-59bbddbfd6-sj647   1/1     Running            0             80s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployment api",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\napi    3/3     1            3           81s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get rs",
  "real": "NAME             DESIRED   CURRENT   READY   AGE\napi-55b9c6bb6b   1         1         0       60s\napi-59bbddbfd6   3         3         3       81s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "rollout status deployment/api --timeout=10s",
  "real": "Waiting for deployment \"api\" rollout to finish: 1 out of 3 new replicas have been updated...\nerror: timed out waiting for the condition",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "rollout history deployment/api",
  "real": "deployment.apps/api \nREVISION  CHANGE-CAUSE\n1         <none>\n2         <none>\n",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "describe deployment api",
  "real": "Name:                   api\nNamespace:              default\nCreationTimestamp:      Sat, 26 Dec 2026 03:29:03 +0000\nLabels:                 <none>\nAnnotations:            deployment.kubernetes.io/revision: 2\nSelector:               app=api\nReplicas:               3 desired | 1 updated | 4 total | 3 available | 1 unavailable\nStrategyType:           RollingUpdate\nMinReadySeconds:        0\nRollingUpdateStrategy:  25% max unavailable, 25% max surge\nPod Template:\n  Labels:  app=api\n  Containers:\n   api:\n    Image:      busybox:1.36\n    Port:       <none>\n    Host Port:  <none>\n    Command:\n      sh\n      -c\n      echo api v2 starting; echo FATAL: config key payments.url missing; exit 1\n    Environment:   <none>\n    Mounts:        <none>\n  Volumes:         <none>\n  Node-Selectors:  <none>\n  Tolerations:     <none>\nConditions:\n  Type           Status  Reason\n  ----           ------  ------\n  Available      True    MinimumReplicasAvailable\n  Progressing    True    ReplicaSetUpdated\nOldReplicaSets:  api-59bbddbfd6 (3/3 replicas created)\nNewReplicaSet:   api-55b9c6bb6b (1/1 replicas created)\nEvents:\n  Type    Reason             Age   From                   Message\n  ----    ------             ----  ----                   -------\n  Normal  ScalingReplicaSet  92s   deployment-controller  Scaled up replica set api-59bbddbfd6 from 0 to 3\n  Normal  ScalingReplicaSet  71s   deployment-controller  Scaled up replica set api-55b9c6bb6b from 0 to 1",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pods -l app=api -o custom-columns=NAME:.metadata.name,STATUS:.status.containerStatuses[0].state.waiting.reason,RESTARTS:.status.containerStatuses[0].restartCount",
  "real": "NAME                   STATUS             RESTARTS\napi-55b9c6bb6b-tns6p   CrashLoopBackOff   3\napi-59bbddbfd6-mjf4k   <none>             0\napi-59bbddbfd6-s62fc   <none>             0\napi-59bbddbfd6-sj647   <none>             0",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs deployment/api",
  "real": "Found 4 pods, using pod/api-59bbddbfd6-mjf4k\napi v1 ready",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs -l app=api --tail=1",
  "real": "api v1 ready\nFATAL: config key payments.url missing\napi v1 ready\napi v1 ready",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "logs -l app=api --previous --tail=2",
  "real": "api v2 starting\nFATAL: config key payments.url missing\nError from server (BadRequest): previous terminated container \"api\" in pod \"api-59bbddbfd6-mjf4k\" not found",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "get events --field-selector type=Warning",
  "real": "LAST SEEN   TYPE      REASON      OBJECT                     MESSAGE\n6s          Warning   BackOff     pod/api-55b9c6bb6b-tns6p   Back-off restarting failed container api in pod api-55b9c6bb6b-tns6p_default(f55deb3d-beaf-40da-9a77-7f40c29036d7)\n5m38s       Warning   BackOff     pod/api                    Back-off restarting failed container api in pod api_default(560e079a-648e-46da-b466-b8bcc2d4d640)\n3m53s       Warning   BackOff     pod/api                    Back-off restarting failed container api in pod api_default(df5764bf-63f1-42e3-92f7-80b336ce0f64)\n2m13s       Warning   BackOff     pod/api                    Back-off restarting failed container api in pod api_default(a9168885-9588-4f8f-ac24-feb72d59f0f0)\n2m34s       Warning   Failed      pod/bad                    Failed to pull image \"nginx:1.2.3\": rpc error: code = NotFound desc = failed to pull and unpack image \"docker.io/library/nginx:1.2.3\": failed to resolve reference \"docker.io/library/nginx:1.2.3\": docker.io/library/nginx:1.2.3: not found\n2m34s       Warning   Failed      pod/bad                    Error: ErrImagePull\n2m9s        Warning   Failed      pod/bad                    Error: ImagePullBackOff\n3m55s       Warning   BackOff     pod/hog                    Back-off restarting failed container hog in pod hog_default(634dbb7e-fcd6-4eb8-8a98-4a325a5f4153)\n3m52s       Warning   BackOff     pod/once                   Back-off restarting failed container once in pod once_default(7d54a304-cf22-4764-b230-0f8fd4dbba23)\n2m11s       Warning   Unhealthy   pod/web                    Liveness probe failed: Get \"http://10.42.0.12:8080/\": dial tcp 10.42.0.12:8080: connect: connection refused",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "rollout undo deployment/api",
  "real": "deployment.apps/api rolled back",
  "rc": 0
 },
 {
  "wait": 40000
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME                   READY   STATUS    RESTARTS   AGE\napi-59bbddbfd6-mjf4k   1/1     Running   0          2m12s\napi-59bbddbfd6-s62fc   1/1     Running   0          2m12s\napi-59bbddbfd6-sj647   1/1     Running   0          2m12s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployment api",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\napi    3/3     3            3           2m13s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "rollout history deployment/api",
  "real": "deployment.apps/api \nREVISION  CHANGE-CAUSE\n2         <none>\n3         <none>\n",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "rollout status deployment/api --timeout=10s",
  "real": "deployment \"api\" successfully rolled out",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get rs",
  "real": "NAME             DESIRED   CURRENT   READY   AGE\napi-55b9c6bb6b   0         0         0       113s\napi-59bbddbfd6   3         3         3       2m14s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "apply -f v2.yaml",
  "real": "deployment.apps/api configured",
  "rc": 0
 },
 {
  "wait": 5000
 },
 {
  "tool": "kubectl",
  "line": "rollout undo deployment/api --to-revision=1",
  "real": "error: unable to find specified revision 1 in history",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "rollout history deployment/api",
  "real": "deployment.apps/api \nREVISION  CHANGE-CAUSE\n3         <none>\n4         <none>\n",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "delete deployment api",
  "real": "deployment.apps \"api\" deleted from default namespace",
  "rc": 0
 }
];
