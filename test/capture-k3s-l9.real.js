// The answers of a real cluster, verbatim: helm v4.3.3 and kubectl on k3s v1.34.1, two scripted runs
// on 25 Dec 2026 (the first: everything about a first chart; the second: what the lessons guess).
// Generated from those captures; do not edit by hand. Each step is a file written, a wait, or a
// command with the answer it got (stdout and stderr together) and its exit code.
export const RUN_A = [
 {
  "tool": "kubectl",
  "line": "version",
  "real": "Client Version: v1.34.1+k3s1\nKustomize Version: v5.7.1\nServer Version: v1.34.1+k3s1",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "version",
  "real": "version.BuildInfo{Version:\"v4.3.3\", GitCommit:\"cd79a8946f4c14b5c153fe988f14d0b2fe32f11c\", GitTreeState:\"clean\", GoVersion:\"go1.27.4\", KubeClientVersion:\"v1.37\"}",
  "rc": 0
 },
 {
  "file": "shop/Chart.yaml",
  "text": "apiVersion: v2\nname: shop\nversion: 0.1.0\nappVersion: \"1.27\"\n"
 },
 {
  "file": "shop/values.yaml",
  "text": "replicas: 1\nimage: nginx:1.27\nstage: dev\nservice:\n  enabled: true\n  port: 80\n"
 },
 {
  "file": "shop/templates/deployment.yaml",
  "text": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  replicas: {{ .Values.replicas }}\n  selector:\n    matchLabels:\n      app: {{ .Release.Name }}\n  template:\n    metadata:\n      labels:\n        app: {{ .Release.Name }}\n    spec:\n      containers:\n      - name: {{ .Chart.Name }}\n        image: {{ .Values.image }}\n        env:\n        - name: STAGE\n          value: {{ .Values.stage | quote }}\n"
 },
 {
  "file": "shop/templates/service.yaml",
  "text": "{{- if .Values.service.enabled }}\napiVersion: v1\nkind: Service\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  selector:\n    app: {{ .Release.Name }}\n  ports:\n  - port: {{ .Values.service.port }}\n    targetPort: 80\n{{- end }}\n"
 },
 {
  "file": "values-prod.yaml",
  "text": "replicas: 3\nstage: prod\n"
 },
 {
  "tool": "helm",
  "line": "template shop ./shop",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template web ./shop",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: web\nspec:\n  selector:\n    app: web\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: web\n  template:\n    metadata:\n      labels:\n        app: web\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set replicas=3",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set stage=prod --set image=nginx:1.28",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.28\n        env:\n        - name: STAGE\n          value: \"prod\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set service.enabled=false",
  "real": "---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop -f values-prod.yaml",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"prod\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop -f values-prod.yaml --set replicas=2",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"prod\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set stage=true",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"true\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set stage=007",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"007\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "show values ./shop",
  "real": "replicas: 1\nimage: nginx:1.27\nstage: dev\nservice:\n  enabled: true\n  port: 80\n",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "show chart ./shop",
  "real": "apiVersion: v2\nappVersion: \"1.27\"\nname: shop\nversion: 0.1.0\n",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "lint ./shop",
  "real": "==> Linting ./shop\n[INFO] Chart.yaml: icon is recommended\n\n1 chart(s) linted, 0 chart(s) failed",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployments",
  "real": "No resources found in default namespace.",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get all",
  "real": "NAME                 TYPE        CLUSTER-IP   EXTERNAL-IP   PORT(S)   AGE\nservice/kubernetes   ClusterIP   10.43.0.1    <none>        443/TCP   23s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED\tSTATUS\tCHART\tAPP VERSION",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template ./shop",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: release-name\nspec:\n  selector:\n    app: release-name\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: release-name\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: release-name\n  template:\n    metadata:\n      labels:\n        app: release-name\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: release-name\nspec:\n  selector:\n    app: release-name\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: release-name\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: release-name\n  template:\n    metadata:\n      labels:\n        app: release-name\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./nope",
  "real": "Error: path \"./nope\" not found",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "install shop ./shop",
  "real": "NAME: shop\nLAST DEPLOYED: Fri Dec 25 03:16:03 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nshop\tdefault  \t1       \t2026-12-25 03:16:03.578859985 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "status shop",
  "real": "NAME: shop\nLAST DEPLOYED: Fri Dec 25 03:16:03 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nRESOURCES:\n==> v1/Deployment\nNAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   0/1     1            0           0s\n\n==> v1/Pod(related)\nNAME                   READY   STATUS              RESTARTS   AGE\nshop-d59f67885-2m54c   0/1     ContainerCreating   0          0s\n\n==> v1/Service\nNAME   TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE\nshop   ClusterIP   10.43.74.129   <none>        80/TCP    0s\n\n\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployments",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   0/1     1            0           1s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pods",
  "real": "NAME                   READY   STATUS              RESTARTS   AGE\nshop-d59f67885-2m54c   0/1     ContainerCreating   0          1s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get svc",
  "real": "NAME         TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE\nkubernetes   ClusterIP   10.43.0.1      <none>        443/TCP   24s\nshop         ClusterIP   10.43.74.129   <none>        80/TCP    1s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get secrets",
  "real": "NAME                         TYPE                 DATA   AGE\nsh.helm.release.v1.shop.v1   helm.sh/release.v1   1      1s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop -o jsonpath={.metadata.labels}",
  "real": "{\"app.kubernetes.io/managed-by\":\"Helm\"}",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop -o jsonpath={.metadata.annotations}",
  "real": "{\"deployment.kubernetes.io/revision\":\"1\",\"meta.helm.sh/release-name\":\"shop\",\"meta.helm.sh/release-namespace\":\"default\"}",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get secret sh.helm.release.v1.shop.v1 -o jsonpath={.metadata.labels}",
  "real": "{\"modifiedAt\":\"1798168563\",\"name\":\"shop\",\"owner\":\"helm\",\"status\":\"deployed\",\"version\":\"1\"}",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "install shop ./shop",
  "real": "level=ERROR msg=\"release name check failed\" error=\"cannot reuse a name that is still in use\"\nError: INSTALLATION FAILED: release name check failed: cannot reuse a name that is still in use",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "install web ./shop --set replicas=2 --set service.enabled=false",
  "real": "NAME: web\nLAST DEPLOYED: Fri Dec 25 03:16:05 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nshop\tdefault  \t1       \t2026-12-25 03:16:03.578859985 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nweb \tdefault  \t1       \t2026-12-25 03:16:05.622210484 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployments",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   0/1     1            0           2s\nweb    0/2     2            0           0s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nnull",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values web",
  "real": "USER-SUPPLIED VALUES:\nreplicas: 2\nservice:\n  enabled: false",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values web --all",
  "real": "COMPUTED VALUES:\nimage: nginx:1.27\nreplicas: 2\nservice:\n  enabled: false\n  port: 80\nstage: dev",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get manifest web",
  "real": "---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: web\n  template:\n    metadata:\n      labels:\n        app: web\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"\n\n",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "status nope",
  "real": "Error: release: not found",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "list -A",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nshop\tdefault  \t1       \t2026-12-25 03:16:03.578859985 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nweb \tdefault  \t1       \t2026-12-25 03:16:05.622210484 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get pods -l app=web",
  "real": "NAME                   READY   STATUS              RESTARTS   AGE\nweb-7f99bb4567-cb8xs   0/1     ContainerCreating   0          2s\nweb-7f99bb4567-f42kh   0/1     ContainerCreating   0          2s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --set replicas=3",
  "real": "Release \"shop\" has been upgraded. Happy Helming!\nNAME: shop\nLAST DEPLOYED: Fri Dec 25 03:16:07 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 2\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nshop\tdefault  \t2       \t2026-12-25 03:16:07.766195377 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nweb \tdefault  \t1       \t2026-12-25 03:16:05.622210484 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION     \n1       \tFri Dec 25 03:16:03 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete\n2       \tFri Dec 25 03:16:07 2026\tdeployed  \tshop-0.1.0\t1.27       \tUpgrade complete",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   0/3     3            0           5s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nreplicas: 3",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --set image=nginx:1.28",
  "real": "Release \"shop\" has been upgraded. Happy Helming!\nNAME: shop\nLAST DEPLOYED: Fri Dec 25 03:16:08 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 3\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nimage: nginx:1.28",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --reuse-values --set stage=prod",
  "real": "Release \"shop\" has been upgraded. Happy Helming!\nNAME: shop\nLAST DEPLOYED: Fri Dec 25 03:16:09 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 4\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nimage: nginx:1.28\nstage: prod",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION     \n1       \tFri Dec 25 03:16:03 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete\n2       \tFri Dec 25 03:16:07 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n3       \tFri Dec 25 03:16:08 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n4       \tFri Dec 25 03:16:09 2026\tdeployed  \tshop-0.1.0\t1.27       \tUpgrade complete",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "rollback shop 1",
  "real": "Rollback was a success! Happy Helming!",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION     \n1       \tFri Dec 25 03:16:03 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete\n2       \tFri Dec 25 03:16:07 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n3       \tFri Dec 25 03:16:08 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n4       \tFri Dec 25 03:16:09 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n5       \tFri Dec 25 03:16:11 2026\tdeployed  \tshop-0.1.0\t1.27       \tRollback to 1   ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nnull",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   0/1     1            0           8s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get secrets",
  "real": "NAME                         TYPE                 DATA   AGE\nsh.helm.release.v1.shop.v1   helm.sh/release.v1   1      9s\nsh.helm.release.v1.shop.v2   helm.sh/release.v1   1      5s\nsh.helm.release.v1.shop.v3   helm.sh/release.v1   1      3s\nsh.helm.release.v1.shop.v4   helm.sh/release.v1   1      2s\nsh.helm.release.v1.shop.v5   helm.sh/release.v1   1      1s\nsh.helm.release.v1.web.v1    helm.sh/release.v1   1      7s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "rollback shop 9",
  "real": "Error: release has no 9 version",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "upgrade nope ./shop",
  "real": "Error: UPGRADE FAILED: \"nope\" has no deployed releases",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "upgrade --install nope ./shop --set service.enabled=false",
  "real": "Release \"nope\" does not exist. Installing it now.\nNAME: nope\nLAST DEPLOYED: Fri Dec 25 03:16:12 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history nope",
  "real": "REVISION\tUPDATED                 \tSTATUS  \tCHART     \tAPP VERSION\tDESCRIPTION     \n1       \tFri Dec 25 03:16:12 2026\tdeployed\tshop-0.1.0\t1.27       \tInstall complete",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nnope\tdefault  \t1       \t2026-12-25 03:16:12.497786136 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nshop\tdefault  \t5       \t2026-12-25 03:16:11.276011726 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nweb \tdefault  \t1       \t2026-12-25 03:16:05.622210484 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "scale deployment shop --replicas=5",
  "real": "deployment.apps/shop scaled",
  "rc": 0
 },
 {
  "wait": 3000
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   0/5     3            0           14s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop",
  "real": "level=WARN msg=\"upgrade failed\" name=shop error=\"conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \\\"kubectl\\\" with subresource \\\"scale\\\" using apps/v1: .spec.replicas\"\nError: UPGRADE FAILED: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas",
  "rc": 1
 },
 {
  "wait": 3000
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   4/5     5            4           19s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION                                                                                                                                                                                                       \n1       \tFri Dec 25 03:16:03 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete                                                                                                                                                                                                  \n2       \tFri Dec 25 03:16:07 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n3       \tFri Dec 25 03:16:08 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n4       \tFri Dec 25 03:16:09 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n5       \tFri Dec 25 03:16:11 2026\tdeployed  \tshop-0.1.0\t1.27       \tRollback to 1                                                                                                                                                                                                     \n6       \tFri Dec 25 03:16:17 2026\tfailed    \tshop-0.1.0\t1.27       \tUpgrade \"shop\" failed: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "install bad ./shop --set replicas=three",
  "real": "Error: INSTALLATION FAILED: server-side apply failed for object default/bad apps/v1, Kind=Deployment: failed to create typed patch object (default/bad; apps/v1, Kind=Deployment): .spec.replicas: expected numeric (int or float), got string",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nbad \tdefault  \t1       \t2026-12-25 03:16:22.323465667 +0000 UTC\tfailed  \tshop-0.1.0\t1.27       \nnope\tdefault  \t1       \t2026-12-25 03:16:12.497786136 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nshop\tdefault  \t6       \t2026-12-25 03:16:17.501483853 +0000 UTC\tfailed  \tshop-0.1.0\t1.27       \nweb \tdefault  \t1       \t2026-12-25 03:16:05.622210484 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list -a",
  "real": "Error: unknown shorthand flag: 'a' in -a",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "install img ./shop --set image=nginx:9.99 --set service.enabled=false",
  "real": "NAME: img\nLAST DEPLOYED: Fri Dec 25 03:16:23 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nbad \tdefault  \t1       \t2026-12-25 03:16:22.323465667 +0000 UTC\tfailed  \tshop-0.1.0\t1.27       \nimg \tdefault  \t1       \t2026-12-25 03:16:23.123352536 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nnope\tdefault  \t1       \t2026-12-25 03:16:12.497786136 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nshop\tdefault  \t6       \t2026-12-25 03:16:17.501483853 +0000 UTC\tfailed  \tshop-0.1.0\t1.27       \nweb \tdefault  \t1       \t2026-12-25 03:16:05.622210484 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "wait": 20000
 },
 {
  "tool": "kubectl",
  "line": "get pods -l app=img",
  "real": "NAME                   READY   STATUS             RESTARTS   AGE\nimg-7f4fbc567f-rsspw   0/1     ImagePullBackOff   0          20s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "status img",
  "real": "NAME: img\nLAST DEPLOYED: Fri Dec 25 03:16:23 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nRESOURCES:\n==> v1/Pod(related)\nNAME                   READY   STATUS             RESTARTS   AGE\nimg-7f4fbc567f-rsspw   0/1     ImagePullBackOff   0          20s\n\n==> v1/Deployment\nNAME   READY   UP-TO-DATE   AVAILABLE   AGE\nimg    0/1     1            0           20s\n\n\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "install wt ./shop --set image=nginx:9.99 --set service.enabled=false --wait --timeout 20s",
  "real": "Error: INSTALLATION FAILED: resource Deployment/default/wt not ready. status: InProgress, message: Available: 0/1\ncontext deadline exceeded",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "list -a",
  "real": "Error: unknown shorthand flag: 'a' in -a",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "history wt",
  "real": "REVISION\tUPDATED                 \tSTATUS\tCHART     \tAPP VERSION\tDESCRIPTION                                                                                               \n1       \tFri Dec 25 03:16:43 2026\tfailed\tshop-0.1.0\t1.27       \tRelease \"wt\" failed: resource Deployment/default/wt not ready. status: InProgress, message: Available: ...",
  "rc": 0
 },
 {
  "file": "shop/templates/deployment.yaml",
  "text": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  replicas: {{ .Values.replicas }\n  selector:\n    matchLabels:\n      app: {{ .Release.Name }}\n  template:\n    metadata:\n      labels:\n        app: {{ .Release.Name }}\n    spec:\n      containers:\n      - name: {{ .Chart.Name }}\n        image: {{ .Values.image }}\n        env:\n        - name: STAGE\n          value: {{ .Values.stage | quote }}\n"
 },
 {
  "tool": "helm",
  "line": "template shop ./shop",
  "real": "Error: parse error at (shop/templates/deployment.yaml:6): unexpected \"}\" in operand\n\nUse --debug flag to render out invalid YAML",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "lint ./shop",
  "real": "Error: 1 chart(s) linted, 1 chart(s) failed\n==> Linting ./shop\n[INFO] Chart.yaml: icon is recommended\n[ERROR] templates/: parse error at (shop/templates/deployment.yaml:6): unexpected \"}\" in operand\n",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop",
  "real": "Error: UPGRADE FAILED: parse error at (shop/templates/deployment.yaml:6): unexpected \"}\" in operand",
  "rc": 1
 },
 {
  "file": "shop/templates/deployment.yaml",
  "text": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  replicas: {{ .Values.replica }}\n  selector:\n    matchLabels:\n      app: {{ .Release.Name }}\n  template:\n    metadata:\n      labels:\n        app: {{ .Release.Name }}\n    spec:\n      containers:\n      - name: {{ .Chart.Name }}\n        image: {{ .Values.image }}\n        env:\n        - name: STAGE\n          value: {{ .Values.stage | quote }}\n"
 },
 {
  "tool": "helm",
  "line": "template shop ./shop",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: \n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "lint ./shop",
  "real": "==> Linting ./shop\n[INFO] Chart.yaml: icon is recommended\n\n1 chart(s) linted, 0 chart(s) failed",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set stage=null",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: \n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value:",
  "rc": 0
 },
 {
  "file": "shop/templates/deployment.yaml",
  "text": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  replicas: {{ .Values.replicas }}\n  selector:\n    matchLabels:\n      app: {{ .Release.Name }}\n  template:\n    metadata:\n      labels:\n        app: {{ .Release.Name }}\n    spec:\n      containers:\n      - name: {{ .Chart.Name }}\n        image: {{ .Values.image }}\n        env:\n        - name: STAGE\n          value: {{ .Values.stage }}\n"
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set stage=true",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: true",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "install st ./shop --set stage=true --set service.enabled=false",
  "real": "Error: INSTALLATION FAILED: server-side apply failed for object default/st apps/v1, Kind=Deployment: failed to create typed patch object (default/st; apps/v1, Kind=Deployment): .spec.template.spec.containers[name=\"shop\"].env[name=\"STAGE\"].value: expected string, got &value.valueUnstructured{Value:true}",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "install st2 ./shop --set stage=yes --set service.enabled=false",
  "real": "Error: INSTALLATION FAILED: server-side apply failed for object default/st2 apps/v1, Kind=Deployment: failed to create typed patch object (default/st2; apps/v1, Kind=Deployment): .spec.template.spec.containers[name=\"shop\"].env[name=\"STAGE\"].value: expected string, got &value.valueUnstructured{Value:true}",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set stage=007",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: 007",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "uninstall img",
  "real": "release \"img\" uninstalled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "uninstall wt",
  "real": "release \"wt\" uninstalled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "uninstall bad",
  "real": "release \"bad\" uninstalled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list -a",
  "real": "Error: unknown shorthand flag: 'a' in -a",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "uninstall shop",
  "real": "release \"shop\" uninstalled",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get deployments",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nnope   1/1     1            1           54s\nweb    2/2     2            2           61s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get secrets",
  "real": "NAME                         TYPE                 DATA   AGE\nsh.helm.release.v1.nope.v1   helm.sh/release.v1   1      55s\nsh.helm.release.v1.st.v1     helm.sh/release.v1   1      2s\nsh.helm.release.v1.st2.v1    helm.sh/release.v1   1      2s\nsh.helm.release.v1.web.v1    helm.sh/release.v1   1      62s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "uninstall shop",
  "real": "Error: uninstall: Release not loaded: shop: release: not found",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "status shop",
  "real": "Error: release: not found",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "Error: release: not found",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "delete deployment web",
  "real": "deployment.apps \"web\" deleted from default namespace",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART     \tAPP VERSION\nnope\tdefault  \t1       \t2026-12-25 03:16:12.497786136 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       \nst  \tdefault  \t1       \t2026-12-25 03:17:05.152760437 +0000 UTC\tfailed  \tshop-0.1.0\t1.27       \nst2 \tdefault  \t1       \t2026-12-25 03:17:05.324364164 +0000 UTC\tfailed  \tshop-0.1.0\t1.27       \nweb \tdefault  \t1       \t2026-12-25 03:16:05.622210484 +0000 UTC\tdeployed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "status web",
  "real": "NAME: web\nLAST DEPLOYED: Fri Dec 25 03:16:05 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade web ./shop --set replicas=2 --set service.enabled=false",
  "real": "Release \"web\" has been upgraded. Happy Helming!\nNAME: web\nLAST DEPLOYED: Fri Dec 25 03:17:08 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 2\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "wait": 3000
 },
 {
  "tool": "kubectl",
  "line": "get deployments",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nnope   1/1     1            1           59s\nweb    2/2     2            2           3s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "uninstall web nope st st2",
  "real": "release \"web\" uninstalled\nrelease \"nope\" uninstalled\nrelease \"st\" uninstalled\nrelease \"st2\" uninstalled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list -a",
  "real": "Error: unknown shorthand flag: 'a' in -a",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "get all",
  "real": "NAME                        READY   STATUS        RESTARTS   AGE\npod/nope-5c89b88d89-jmx8r   1/1     Terminating   0          60s\npod/web-7f99bb4567-m5ln6    0/1     Completed     0          4s\npod/web-7f99bb4567-wkhhb    0/1     Completed     0          4s\n\nNAME                 TYPE        CLUSTER-IP   EXTERNAL-IP   PORT(S)   AGE\nservice/kubernetes   ClusterIP   10.43.0.1    <none>        443/TCP   92s",
  "rc": 0
 }
];
export const RUN_B = [
 {
  "tool": "kubectl",
  "line": "version",
  "real": "Client Version: v1.34.1+k3s1\nKustomize Version: v5.7.1\nServer Version: v1.34.1+k3s1",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "version",
  "real": "version.BuildInfo{Version:\"v4.3.3\", GitCommit:\"cd79a8946f4c14b5c153fe988f14d0b2fe32f11c\", GitTreeState:\"clean\", GoVersion:\"go1.27.4\", KubeClientVersion:\"v1.37\"}",
  "rc": 0
 },
 {
  "file": "shop/Chart.yaml",
  "text": "apiVersion: v2\nname: shop\nversion: 0.1.0\nappVersion: \"1.27\"\n"
 },
 {
  "file": "shop/values.yaml",
  "text": "replicas: 1\nimage: nginx:1.27\nstage: dev\nservice:\n  enabled: true\n  port: 80\n"
 },
 {
  "file": "shop/templates/deployment.yaml",
  "text": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  replicas: {{ .Values.replicas }}\n  selector:\n    matchLabels:\n      app: {{ .Release.Name }}\n  template:\n    metadata:\n      labels:\n        app: {{ .Release.Name }}\n    spec:\n      containers:\n      - name: {{ .Chart.Name }}\n        image: {{ .Values.image }}\n        env:\n        - name: STAGE\n          value: {{ .Values.stage | quote }}\n"
 },
 {
  "file": "shop/templates/service.yaml",
  "text": "{{- if .Values.service.enabled }}\napiVersion: v1\nkind: Service\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  selector:\n    app: {{ .Release.Name }}\n  ports:\n  - port: {{ .Values.service.port }}\n    targetPort: 80\n{{- end }}\n"
 },
 {
  "file": "values-prod.yaml",
  "text": "replicas: 3\nstage: prod\n"
 },
 {
  "file": "values-big.yaml",
  "text": "replicas: 4\n"
 },
 {
  "tool": "helm",
  "line": "show values shop",
  "real": "replicas: 1\nimage: nginx:1.27\nstage: dev\nservice:\n  enabled: true\n  port: 80\n",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set replicas=3 --set replicas=4",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 4\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set replicas=3,stage=prod",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"prod\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop -f values-nope.yaml",
  "real": "Error: open values-nope.yaml: no such file or directory",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --sets replicas=3",
  "real": "Error: unknown flag: --sets",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "template shop ./shop -f values-prod.yaml -f values-big.yaml",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 4\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"prod\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "template shop ./shop --set service.port=8080",
  "real": "---\n# Source: shop/templates/service.yaml\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 8080\n    targetPort: 80\n\n---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "install shop",
  "real": "Error: INSTALLATION FAILED: must either provide a name or specify --generate-name",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "install shop ./nope",
  "real": "Error: INSTALLATION FAILED: path \"./nope\" not found",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "install ./shop",
  "real": "Error: INSTALLATION FAILED: must either provide a name or specify --generate-name",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "install shop ./shop -f values-prod.yaml",
  "real": "NAME: shop\nLAST DEPLOYED: Fri Dec 25 03:24:18 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 1\nDESCRIPTION: Install complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nreplicas: 3\nstage: prod",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop --all",
  "real": "COMPUTED VALUES:\nimage: nginx:1.27\nreplicas: 3\nservice:\n  enabled: true\n  port: 80\nstage: prod",
  "rc": 0
 },
 {
  "wait": 15000
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   3/3     3            3           15s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --set service.enabled=false",
  "real": "Release \"shop\" has been upgraded. Happy Helming!\nNAME: shop\nLAST DEPLOYED: Fri Dec 25 03:24:33 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 2\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get svc",
  "real": "NAME         TYPE        CLUSTER-IP   EXTERNAL-IP   PORT(S)   AGE\nkubernetes   ClusterIP   10.43.0.1    <none>        443/TCP   33s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get manifest shop",
  "real": "---\n# Source: shop/templates/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n      - name: shop\n        image: nginx:1.27\n        env:\n        - name: STAGE\n          value: \"dev\"\n\n",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION     \n1       \tFri Dec 25 03:24:18 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete\n2       \tFri Dec 25 03:24:33 2026\tdeployed  \tshop-0.1.0\t1.27       \tUpgrade complete",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "rollback shop",
  "real": "Rollback was a success! Happy Helming!",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION     \n1       \tFri Dec 25 03:24:18 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete\n2       \tFri Dec 25 03:24:33 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n3       \tFri Dec 25 03:24:35 2026\tdeployed  \tshop-0.1.0\t1.27       \tRollback to 1   ",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get svc",
  "real": "NAME         TYPE        CLUSTER-IP      EXTERNAL-IP   PORT(S)   AGE\nkubernetes   ClusterIP   10.43.0.1       <none>        443/TCP   36s\nshop         ClusterIP   10.43.213.101   <none>        80/TCP    1s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nreplicas: 3\nstage: prod",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade --install shop ./shop --set replicas=2",
  "real": "Release \"shop\" has been upgraded. Happy Helming!\nNAME: shop\nLAST DEPLOYED: Fri Dec 25 03:24:37 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 4\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "get secrets",
  "real": "NAME                         TYPE                 DATA   AGE\nsh.helm.release.v1.shop.v1   helm.sh/release.v1   1      19s\nsh.helm.release.v1.shop.v2   helm.sh/release.v1   1      3s\nsh.helm.release.v1.shop.v3   helm.sh/release.v1   1      2s\nsh.helm.release.v1.shop.v4   helm.sh/release.v1   1      0s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --set replicas=2 --reuse-values --set stage=qa",
  "real": "Release \"shop\" has been upgraded. Happy Helming!\nNAME: shop\nLAST DEPLOYED: Fri Dec 25 03:24:37 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 5\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop",
  "real": "USER-SUPPLIED VALUES:\nreplicas: 2\nstage: qa",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "get values shop --all",
  "real": "COMPUTED VALUES:\nimage: nginx:1.27\nreplicas: 2\nservice:\n  enabled: true\n  port: 80\nstage: qa",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "scale deployment shop --replicas=5",
  "real": "deployment.apps/shop scaled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --set replicas=5",
  "real": "Release \"shop\" has been upgraded. Happy Helming!\nNAME: shop\nLAST DEPLOYED: Fri Dec 25 03:24:39 2026\nNAMESPACE: default\nSTATUS: deployed\nREVISION: 6\nDESCRIPTION: Upgrade complete\nTEST SUITE: None",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION     \n1       \tFri Dec 25 03:24:18 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete\n2       \tFri Dec 25 03:24:33 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n3       \tFri Dec 25 03:24:35 2026\tsuperseded\tshop-0.1.0\t1.27       \tRollback to 1   \n4       \tFri Dec 25 03:24:37 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n5       \tFri Dec 25 03:24:37 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete\n6       \tFri Dec 25 03:24:39 2026\tdeployed  \tshop-0.1.0\t1.27       \tUpgrade complete",
  "rc": 0
 },
 {
  "wait": 10000
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   5/5     5            5           32s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "scale deployment shop --replicas=2",
  "real": "deployment.apps/shop scaled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --reuse-values --set image=nginx:1.28",
  "real": "level=WARN msg=\"upgrade failed\" name=shop error=\"conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \\\"kubectl\\\" with subresource \\\"scale\\\" using apps/v1: .spec.replicas\"\nError: UPGRADE FAILED: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION                                                                                                                                                                                                       \n1       \tFri Dec 25 03:24:18 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete                                                                                                                                                                                                  \n2       \tFri Dec 25 03:24:33 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n3       \tFri Dec 25 03:24:35 2026\tsuperseded\tshop-0.1.0\t1.27       \tRollback to 1                                                                                                                                                                                                     \n4       \tFri Dec 25 03:24:37 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n5       \tFri Dec 25 03:24:37 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n6       \tFri Dec 25 03:24:39 2026\tdeployed  \tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n7       \tFri Dec 25 03:24:50 2026\tfailed    \tshop-0.1.0\t1.27       \tUpgrade \"shop\" failed: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas",
  "rc": 0
 },
 {
  "wait": 10000
 },
 {
  "tool": "kubectl",
  "line": "get deployment shop",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\nshop   2/2     2            2           43s",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "describe deployment shop",
  "real": "Name:                   shop\nNamespace:              default\nCreationTimestamp:      Fri, 25 Dec 2026 03:24:18 +0000\nLabels:                 app.kubernetes.io/managed-by=Helm\nAnnotations:            deployment.kubernetes.io/revision: 6\n                        meta.helm.sh/release-name: shop\n                        meta.helm.sh/release-namespace: default\nSelector:               app=shop\nReplicas:               2 desired | 2 updated | 2 total | 2 available | 0 unavailable\nStrategyType:           RollingUpdate\nMinReadySeconds:        0\nRollingUpdateStrategy:  25% max unavailable, 25% max surge\nPod Template:\n  Labels:  app=shop\n  Containers:\n   shop:\n    Image:      nginx:1.27\n    Port:       <none>\n    Host Port:  <none>\n    Environment:\n      STAGE:       dev\n    Mounts:        <none>\n  Volumes:         <none>\n  Node-Selectors:  <none>\n  Tolerations:     <none>\nConditions:\n  Type           Status  Reason\n  ----           ------  ------\n  Available      True    MinimumReplicasAvailable\n  Progressing    True    NewReplicaSetAvailable\nOldReplicaSets:  shop-5d6ff87559 (0/0 replicas created), shop-6d94dd96cd (0/0 replicas created)\nNewReplicaSet:   shop-d59f67885 (2/2 replicas created)\nEvents:\n  Type    Reason             Age                 From                   Message\n  ----    ------             ----                ----                   -------\n  Normal  ScalingReplicaSet  43s                 deployment-controller  Scaled up replica set shop-5d6ff87559 from 0 to 3\n  Normal  ScalingReplicaSet  27s                 deployment-controller  Scaled down replica set shop-5d6ff87559 from 3 to 1\n  Normal  ScalingReplicaSet  27s                 deployment-controller  Scaled up replica set shop-d59f67885 from 0 to 1\n  Normal  ScalingReplicaSet  25s                 deployment-controller  Scaled up replica set shop-d59f67885 from 1 to 2\n  Normal  ScalingReplicaSet  25s                 deployment-controller  Scaled up replica set shop-5d6ff87559 from 1 to 2\n  Normal  ScalingReplicaSet  24s                 deployment-controller  Scaled down replica set shop-5d6ff87559 from 2 to 1\n  Normal  ScalingReplicaSet  23s                 deployment-controller  Scaled down replica set shop-5d6ff87559 from 1 to 0\n  Normal  ScalingReplicaSet  23s                 deployment-controller  Scaled up replica set shop-6d94dd96cd from 0 to 1\n  Normal  ScalingReplicaSet  23s                 deployment-controller  Scaled up replica set shop-d59f67885 from 2 to 5\n  Normal  ScalingReplicaSet  11s (x10 over 23s)  deployment-controller  (combined from similar events): Scaled down replica set shop-d59f67885 from 5 to 2",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "set image deployment/shop shop=nginx:1.27",
  "real": "",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "upgrade shop ./shop --reuse-values --set stage=prod2",
  "real": "level=WARN msg=\"upgrade failed\" name=shop error=\"conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \\\"kubectl\\\" with subresource \\\"scale\\\" using apps/v1: .spec.replicas\"\nError: UPGRADE FAILED: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "history shop",
  "real": "REVISION\tUPDATED                 \tSTATUS    \tCHART     \tAPP VERSION\tDESCRIPTION                                                                                                                                                                                                       \n1       \tFri Dec 25 03:24:18 2026\tsuperseded\tshop-0.1.0\t1.27       \tInstall complete                                                                                                                                                                                                  \n2       \tFri Dec 25 03:24:33 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n3       \tFri Dec 25 03:24:35 2026\tsuperseded\tshop-0.1.0\t1.27       \tRollback to 1                                                                                                                                                                                                     \n4       \tFri Dec 25 03:24:37 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n5       \tFri Dec 25 03:24:37 2026\tsuperseded\tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n6       \tFri Dec 25 03:24:39 2026\tdeployed  \tshop-0.1.0\t1.27       \tUpgrade complete                                                                                                                                                                                                  \n7       \tFri Dec 25 03:24:50 2026\tfailed    \tshop-0.1.0\t1.27       \tUpgrade \"shop\" failed: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas\n8       \tFri Dec 25 03:25:02 2026\tfailed    \tshop-0.1.0\t1.27       \tUpgrade \"shop\" failed: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas",
  "rc": 0
 },
 {
  "tool": "kubectl",
  "line": "create deployment api --image=nginx:1.27",
  "real": "deployment.apps/api created",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "install api ./shop --set service.enabled=false",
  "real": "Error: INSTALLATION FAILED: unable to continue with install: Deployment \"api\" in namespace \"default\" exists and cannot be imported into the current release: invalid ownership metadata; label validation error: missing key \"app.kubernetes.io/managed-by\": must be set to \"Helm\"; annotation validation error: missing key \"meta.helm.sh/release-name\": must be set to \"api\"; annotation validation error: missing key \"meta.helm.sh/release-namespace\": must be set to \"default\"",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS\tCHART     \tAPP VERSION\nshop\tdefault  \t8       \t2026-12-25 03:25:02.145153679 +0000 UTC\tfailed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "status api",
  "real": "Error: release: not found",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "uninstall api",
  "real": "Error: uninstall: Release not loaded: api: release: not found",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "get deployment api",
  "real": "NAME   READY   UP-TO-DATE   AVAILABLE   AGE\napi    0/1     1            0           1s",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "rollback shop 99",
  "real": "Error: release has no 99 version",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "rollback nope",
  "real": "Error: release: not found",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "upgrade shop",
  "real": "Error: \"helm upgrade\" requires 2 arguments\n\nUsage:  helm upgrade [RELEASE] [CHART] [flags]",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "history shop --max 2",
  "real": "REVISION\tUPDATED                 \tSTATUS\tCHART     \tAPP VERSION\tDESCRIPTION                                                                                                                                                                                                       \n7       \tFri Dec 25 03:24:50 2026\tfailed\tshop-0.1.0\t1.27       \tUpgrade \"shop\" failed: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas\n8       \tFri Dec 25 03:25:02 2026\tfailed\tshop-0.1.0\t1.27       \tUpgrade \"shop\" failed: conflict occurred while applying object default/shop apps/v1, Kind=Deployment: Apply failed with 1 conflict: conflict with \"kubectl\" with subresource \"scale\" using apps/v1: .spec.replicas",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list --all",
  "real": "Error: unknown flag: --all",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "list --failed",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS\tCHART     \tAPP VERSION\nshop\tdefault  \t8       \t2026-12-25 03:25:02.145153679 +0000 UTC\tfailed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "install bad ./shop --set replicas=three",
  "real": "Error: INSTALLATION FAILED: server-side apply failed for object default/bad apps/v1, Kind=Deployment: failed to create typed patch object (default/bad; apps/v1, Kind=Deployment): .spec.replicas: expected numeric (int or float), got string",
  "rc": 1
 },
 {
  "tool": "helm",
  "line": "uninstall bad",
  "real": "release \"bad\" uninstalled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "list",
  "real": "NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS\tCHART     \tAPP VERSION\nshop\tdefault  \t8       \t2026-12-25 03:25:02.145153679 +0000 UTC\tfailed\tshop-0.1.0\t1.27       ",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "uninstall shop",
  "real": "release \"shop\" uninstalled",
  "rc": 0
 },
 {
  "tool": "helm",
  "line": "uninstall shop",
  "real": "Error: uninstall: Release not loaded: shop: release: not found",
  "rc": 1
 },
 {
  "tool": "kubectl",
  "line": "get all",
  "real": "NAME                       READY   STATUS        RESTARTS   AGE\npod/api-656f6f6486-54d24   1/1     Running       0          3s\npod/shop-d59f67885-b9w4l   1/1     Terminating   0          27s\npod/shop-d59f67885-wdqxm   1/1     Terminating   0          29s\n\nNAME                 TYPE        CLUSTER-IP   EXTERNAL-IP   PORT(S)   AGE\nservice/kubernetes   ClusterIP   10.43.0.1    <none>        443/TCP   64s\n\nNAME                  READY   UP-TO-DATE   AVAILABLE   AGE\ndeployment.apps/api   1/1     1            1           3s\n\nNAME                             DESIRED   CURRENT   READY   AGE\nreplicaset.apps/api-656f6f6486   1         1         1       3s",
  "rc": 0
 }
];
