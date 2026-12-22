// The answers of a real cluster, verbatim: kubectl on k3s v1.34.1 with its own traefik 3.5.1,
// one scripted run of 269 commands on 22 Dec 2026. Generated from that capture; do not edit by hand.
// Each command maps to its answers in the order it was typed. <NGINX PAGE> stands for the 615 bytes
// of nginx's welcome page, <HTTPD PAGE> for Apache's.
export const REAL = {
 "get ingressclass": [
  "NAME      CONTROLLER                      PARAMETERS   AGE\ntraefik   traefik.io/ingress-controller   <none>       11s"
 ],
 "get ingressclass traefik -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: IngressClass\nmetadata:\n  annotations:\n    ingressclass.kubernetes.io/is-default-class: \"true\"\n    meta.helm.sh/release-name: traefik\n    meta.helm.sh/release-namespace: kube-system\n  creationTimestamp: \"2026-12-22T03:53:30Z\"\n  generation: 1\n  labels:\n    app.kubernetes.io/instance: traefik-kube-system\n    app.kubernetes.io/managed-by: Helm\n    app.kubernetes.io/name: traefik\n    helm.sh/chart: traefik-34.2.1_up34.2.0\n  name: traefik\n  resourceVersion: \"569\"\n  uid: 67da7ed1-f52e-4d14-a345-aa2f744c311e\nspec:\n  controller: traefik.io/ingress-controller"
 ],
 "describe ingressclass traefik": [
  "Name:         traefik\nLabels:       app.kubernetes.io/instance=traefik-kube-system\n              app.kubernetes.io/managed-by=Helm\n              app.kubernetes.io/name=traefik\n              helm.sh/chart=traefik-34.2.1_up34.2.0\nAnnotations:  ingressclass.kubernetes.io/is-default-class: true\n              meta.helm.sh/release-name: traefik\n              meta.helm.sh/release-namespace: kube-system\nController:   traefik.io/ingress-controller\nEvents:       <none>"
 ],
 "get ingress": [
  "No resources found in default namespace.",
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      0s",
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      6s",
  "NAME    CLASS     HOSTS          ADDRESS      PORTS   AGE\nshort   traefik   shop.example   172.17.0.2   80      0s",
  "NAME    CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop    traefik   shop.example   172.17.0.2   80      6s\nshort   traefik   shop.example   172.17.0.2   80      7s",
  "NAME    CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop    traefik   shop.example   172.17.0.2   80      21s\nshort   traefik   shop.example   172.17.0.2   80      22s",
  "NAME    CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop    traefik   shop.example   172.17.0.2   80      36s\nshort   traefik   shop.example   172.17.0.2   80      37s",
  "NAME    CLASS     HOSTS           ADDRESS      PORTS   AGE\nghost   traefik   ghost.example   172.17.0.2   80      6s\nshop    traefik   shop.example    172.17.0.2   80      42s\nshort   traefik   shop.example    172.17.0.2   80      43s",
  "NAME    CLASS     HOSTS           ADDRESS      PORTS   AGE\nempty   traefik   empty.example   172.17.0.2   80      5s\nghost   traefik   ghost.example   172.17.0.2   80      12s\nshop    traefik   shop.example    172.17.0.2   80      48s\nshort   traefik   shop.example    172.17.0.2   80      49s",
  "NAME    CLASS     HOSTS           ADDRESS      PORTS   AGE\nempty   traefik   empty.example   172.17.0.2   80      11s\nghost   traefik   ghost.example   172.17.0.2   80      18s\nport    traefik   port.example    172.17.0.2   80      5s\nshop    traefik   shop.example    172.17.0.2   80      54s\nshort   traefik   shop.example    172.17.0.2   80      55s",
  "NAME    CLASS     HOSTS           ADDRESS      PORTS   AGE\nempty   traefik   empty.example   172.17.0.2   80      39s\nghost   traefik   ghost.example   172.17.0.2   80      46s\nnamed   traefik   named.example   172.17.0.2   80      27s\nother   nginx     other.example                80      6s\nport    traefik   port.example    172.17.0.2   80      33s\nshop    traefik   shop.example    172.17.0.2   80      82s\nshort   traefik   shop.example    172.17.0.2   80      83s",
  "NAME        CLASS     HOSTS               ADDRESS      PORTS   AGE\nempty       traefik   empty.example       172.17.0.2   80      52s\nghost       traefik   ghost.example       172.17.0.2   80      59s\nnamed       traefik   named.example       172.17.0.2   80      40s\nnoclass     traefik   noclass.example     172.17.0.2   80      12s\nother       nginx     other.example                    80      19s\nport        traefik   port.example        172.17.0.2   80      46s\nshop        traefik   shop.example        172.17.0.2   80      95s\nshort       traefik   shop.example        172.17.0.2   80      96s\nviacreate   traefik   viacreate.example   172.17.0.2   80      5s",
  "NAME        CLASS     HOSTS               ADDRESS      PORTS   AGE\nempty       traefik   empty.example       172.17.0.2   80      89s\nghost       traefik   ghost.example       172.17.0.2   80      96s\nnamed       traefik   named.example       172.17.0.2   80      77s\nnoclass     traefik   noclass.example     172.17.0.2   80      49s\nother       nginx     other.example                    80      56s\nport        traefik   port.example        172.17.0.2   80      83s\nshop        traefik   shop.example        172.17.0.2   80      2m12s\nshort       traefik   shop.example        172.17.0.2   80      2m13s\ntwin        traefik   shop.example        172.17.0.2   80      5s\nviacreate   traefik   viacreate.example   172.17.0.2   80      42s",
  "NAME        CLASS     HOSTS               ADDRESS      PORTS   AGE\nempty       traefik   empty.example       172.17.0.2   80      101s\nghost       traefik   ghost.example       172.17.0.2   80      108s\nnamed       traefik   named.example       172.17.0.2   80      89s\nnoclass     traefik   noclass.example     172.17.0.2   80      61s\nother       nginx     other.example                    80      68s\nport        traefik   port.example        172.17.0.2   80      95s\nshop        traefik   shop.example        172.17.0.2   80      2m24s\nshort       traefik   shop.example        172.17.0.2   80      2m25s\nviacreate   traefik   viacreate.example   172.17.0.2   80      54s",
  "No resources found in default namespace."
 ],
 "get ing": [
  "No resources found in default namespace."
 ],
 "get ingresses": [
  "No resources found in default namespace."
 ],
 "get ingress -A": [
  "No resources found",
  "NAMESPACE   NAME        CLASS     HOSTS               ADDRESS      PORTS   AGE\ndefault     empty       traefik   empty.example       172.17.0.2   80      59s\ndefault     ghost       traefik   ghost.example       172.17.0.2   80      66s\ndefault     named       traefik   named.example       172.17.0.2   80      47s\ndefault     noclass     traefik   noclass.example     172.17.0.2   80      19s\ndefault     other       nginx     other.example                    80      26s\ndefault     port        traefik   port.example        172.17.0.2   80      53s\ndefault     shop        traefik   shop.example        172.17.0.2   80      102s\ndefault     short       traefik   shop.example        172.17.0.2   80      103s\ndefault     viacreate   traefik   viacreate.example   172.17.0.2   80      12s\nstaging     shop        traefik   staging.example     172.17.0.2   80      6s"
 ],
 "apply -f /tmp/shop.yaml": [
  "deployment.apps/shop created"
 ],
 "expose deployment shop --port=80": [
  "service/shop exposed"
 ],
 "run client --image=busybox:1.36 --command -- sleep 3600": [
  "pod/client created"
 ],
 "exec client -- wget -qO- http://shop": [
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "<HTTPD PAGE>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "<NGINX PAGE>",
  "<NGINX PAGE>",
  "<NGINX PAGE>",
  "wget: server returned error: HTTP/1.1 503 Service Unavailable\ncommand terminated with exit code 1",
  "<NGINX PAGE>"
 ],
 "create ingress shop --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created",
  "error: failed to create ingress: ingresses.networking.k8s.io \"shop\" already exists"
 ],
 "get ingress shop": [
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      6s"
 ],
 "get ing shop -o wide": [
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      7s"
 ],
 "get ingress shop -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  creationTimestamp: \"2026-12-22T03:54:05Z\"\n  generation: 1\n  name: shop\n  namespace: default\n  resourceVersion: \"691\"\n  uid: 5b413dd3-489c-41c8-840e-a1ecfaed9e88\nspec:\n  ingressClassName: traefik\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\nstatus:\n  loadBalancer:\n    ingress:\n    - ip: 172.17.0.2",
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  annotations:\n    kubectl.kubernetes.io/last-applied-configuration: |\n      {\"apiVersion\":\"networking.k8s.io/v1\",\"kind\":\"Ingress\",\"metadata\":{\"annotations\":{},\"name\":\"shop\",\"namespace\":\"default\"},\"spec\":{\"rules\":[{\"host\":\"shop.example\",\"http\":{\"paths\":[{\"backend\":{\"service\":{\"name\":\"shop\",\"port\":{\"number\":80}}},\"path\":\"/\",\"pathType\":\"Prefix\"}]}}]}}\n  creationTimestamp: \"2026-12-22T03:54:27Z\"\n  generation: 1\n  name: shop\n  namespace: default\n  resourceVersion: \"703\"\n  uid: c5e04935-7302-4c4b-b1b4-7f2f7b726809\nspec:\n  ingressClassName: traefik\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\nstatus:\n  loadBalancer:\n    ingress:\n    - ip: 172.17.0.2"
 ],
 "describe ingress shop": [
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /   shop:80 (10.42.0.8:80,10.42.0.7:80)\nAnnotations:    <none>\nEvents:         <none>",
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /   shop:80 (10.42.0.8:80,10.42.0.7:80)\nAnnotations:    <none>\nEvents:         <none>",
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /         shop:80 (10.42.0.8:80,10.42.0.7:80)\n                /api      api:80 (10.42.0.10:80)\n                /status   api:80 (10.42.0.10:80)\n                /docs     docs:80 (10.42.0.11:80)\nAnnotations:    <none>\nEvents:         <none>",
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /         shop:80 ()\n                /api      api:80 (10.42.0.10:80)\n                /status   api:80 (10.42.0.10:80)\n                /docs     docs:80 (10.42.0.11:80)\nAnnotations:    <none>\nEvents:         <none>",
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /         shop:80 (10.42.0.13:80,10.42.0.12:80)\n                /api      api:80 (10.42.0.10:80)\n                /status   api:80 (10.42.0.10:80)\n                /docs     docs:80 (10.42.0.11:80)\nAnnotations:    <none>\nEvents:         <none>",
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /         shop:80 (10.42.0.13:80,10.42.0.12:80)\n                /api      api:80 (<error: services \"api\" not found>)\n                /status   api:80 (<error: services \"api\" not found>)\n                /docs     docs:80 (10.42.0.11:80)\nAnnotations:    <none>\nEvents:         <none>"
 ],
 "describe ing shop": [
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /   shop:80 (10.42.0.8:80,10.42.0.7:80)\nAnnotations:    <none>\nEvents:         <none>"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].host}": [
  "shop.example"
 ],
 "get ingress shop -o jsonpath={.spec.ingressClassName}": [
  "traefik",
  "traefik"
 ],
 "get ingress shop -o jsonpath={.status.loadBalancer.ingress[0].ip}": [
  "172.17.0.2"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[0].backend.service.name}": [
  "shop"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[0].pathType}": [
  "Prefix"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[0].path}": [
  "/"
 ],
 "get ingress shop -o name": [
  "ingress.networking.k8s.io/shop"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/": [
  "<NGINX PAGE>",
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: other.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/nope": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: SHOP.example http://traefik.kube-system": [
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example:80 http://traefik.kube-system": [
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: www.shop.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system.svc.cluster.local": [
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik": [
  "wget: bad address 'traefik'\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 http://shop.example": [
  "wget: bad address 'shop.example'\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system:8080": [
  "wget: download timed out\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header=Host: shop.example http://traefik.kube-system": [
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://172.17.0.2": [
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 http://172.17.0.2": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "get ingress,svc": [
  "NAME                             CLASS     HOSTS          ADDRESS      PORTS   AGE\ningress.networking.k8s.io/shop   traefik   shop.example   172.17.0.2   80      16s\n\nNAME                 TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE\nservice/kubernetes   ClusterIP   10.43.0.1      <none>        443/TCP   93s\nservice/shop         ClusterIP   10.43.192.77   <none>        80/TCP    38s"
 ],
 "get deploy,svc,ingress": [
  "NAME                   READY   UP-TO-DATE   AVAILABLE   AGE\ndeployment.apps/shop   2/2     2            2           39s\n\nNAME                 TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE\nservice/kubernetes   ClusterIP   10.43.0.1      <none>        443/TCP   94s\nservice/shop         ClusterIP   10.43.192.77   <none>        80/TCP    39s\n\nNAME                             CLASS     HOSTS          ADDRESS      PORTS   AGE\ningress.networking.k8s.io/shop   traefik   shop.example   172.17.0.2   80      17s"
 ],
 "get ingress --show-labels": [
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE   LABELS\nshop   traefik   shop.example   172.17.0.2   80      17s   <none>"
 ],
 "get ingress -o custom-columns=NAME:.metadata.name,HOST:.spec.rules[0].host,SERVICE:.spec.rules[0].http.paths[0].backend.service.name": [
  "NAME   HOST           SERVICE\nshop   shop.example   shop"
 ],
 "get events --field-selector involvedObject.kind=Ingress": [
  "No resources found in default namespace."
 ],
 "create ingress shop2 --rule=shop.example/*=shop:80 --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: shop2\nspec:\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress exact --rule=shop.example/=shop:80 --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: exact\nspec:\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Exact\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress pfx --rule=shop.example/api*=api:80 --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: pfx\nspec:\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: api\n            port:\n              number: 80\n        path: /api\n        pathType: Prefix\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress cls --class=traefik --rule=shop.example/*=shop:80 --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: cls\nspec:\n  ingressClassName: traefik\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress dflt --default-backend=shop:80 --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: dflt\nspec:\n  defaultBackend:\n    service:\n      name: shop\n      port:\n        number: 80\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress tls --rule=shop.example/*=shop:80,tls=shop-tls --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: tls\nspec:\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\n  tls:\n  - hosts:\n    - shop.example\n    secretName: shop-tls\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress named --rule=shop.example/*=shop:http --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: named\nspec:\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              name: http\n        path: /\n        pathType: Prefix\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress nohost --rule=/*=shop:80 --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: nohost\nspec:\n  rules:\n  - http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress two --rule=shop.example/*=shop:80 --rule=api.example/*=api:80 --dry-run=client -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: two\nspec:\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\n  - host: api.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: api\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\nstatus:\n  loadBalancer: {}"
 ],
 "create ingress bad": [
  "error: not enough information provided: every ingress has to either specify a default-backend (which catches all traffic) or a list of rules (which catch specific paths)"
 ],
 "create ingress bad --rule=shop.example": [
  "error: rule shop.example is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress bad --rule=shop.example/*=shop": [
  "error: rule shop.example/*=shop is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress bad --rule=shop.example=shop:80": [
  "error: rule shop.example=shop:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress bad --rule=shop.example/*=:80": [
  "error: rule shop.example/*=:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress": [
  "error: exactly one NAME is required, got 0\nSee 'kubectl create ingress -h' for help and examples"
 ],
 "create ingress bad --rule": [
  "error: flag needs an argument: --rule\nSee 'kubectl create ingress --help' for usage."
 ],
 "create ingress bad --rules=shop.example/*=shop:80": [
  "error: unknown flag: --rules\nSee 'kubectl create ingress --help' for usage."
 ],
 "create ingress Bad --rule=shop.example/*=shop:80": [
  "error: failed to create ingress: Ingress.networking.k8s.io \"Bad\" is invalid: metadata.name: Invalid value: \"Bad\": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')"
 ],
 "create ingress bad --rule=http://shop.example/*=shop:80": [
  "error: rule http://shop.example/*=shop:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress bad --rule=shop.example:8080/*=shop:80": [
  "error: rule shop.example:8080/*=shop:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress bad --rule=Shop.Example/*=shop:80": [
  "error: failed to create ingress: Ingress.networking.k8s.io \"bad\" is invalid: spec.rules[0].host: Invalid value: \"Shop.Example\": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')"
 ],
 "create ingress bad --rule=shop.example/*=shop:99999": [
  "error: failed to create ingress: Ingress.networking.k8s.io \"bad\" is invalid: spec.rules[0].http.paths[0].backend.service.port.number: Invalid value: 99999: must be between 1 and 65535, inclusive"
 ],
 "create ingress bad --rule=shop.example/*=shop:0": [
  "error: failed to create ingress: Ingress.networking.k8s.io \"bad\" is invalid: spec.rules[0].http.paths[0].backend: Required value: port name or number is required"
 ],
 "create ing short --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/short created"
 ],
 "delete ingress shop": [
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "Error from server (NotFound): ingresses.networking.k8s.io \"shop\" not found"
 ],
 "delete ingress nope": [
  "Error from server (NotFound): ingresses.networking.k8s.io \"nope\" not found"
 ],
 "describe ingress nope": [
  "Error from server (NotFound): ingresses.networking.k8s.io \"nope\" not found"
 ],
 "get ingress nope": [
  "Error from server (NotFound): ingresses.networking.k8s.io \"nope\" not found"
 ],
 "apply -f /tmp/ing.yaml": [
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop unchanged",
  "ingress.networking.k8s.io/shop configured"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/index.html": [
  "<NGINX PAGE>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/50x.html": [
  "<!DOCTYPE html>\n<html>\n<head>\n<title>Error</title>\n<style>\nhtml { color-scheme: light dark; }\nbody { width: 35em; margin: 0 auto;\nfont-family: Tahoma, Verdana, Arial, sans-serif; }\n</style>\n</head>\n<body>\n<h1>An error occurred.</h1>\n<p>Sorry, the page you are looking for is currently unavailable.<br/>\nPlease try again later.</p>\n<p>If you are the system administrator of this resource then you should check\nthe error log for details.</p>\n<p><em>Faithfully yours, nginx.</em></p>\n</body>\n</html>"
 ],
 "apply -f /tmp/api.yaml": [
  "deployment.apps/api created"
 ],
 "expose deployment api --port=80": [
  "service/api exposed",
  "service/api exposed"
 ],
 "apply -f /tmp/docs.yaml": [
  "deployment.apps/docs created"
 ],
 "expose deployment docs --port=80": [
  "service/docs exposed"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/api": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "",
  "api answers",
  "api answers",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "api answers"
 ],
 "exec deploy/api -- touch /usr/share/nginx/html/api": [
  ""
 ],
 "exec deploy/api -- sh -c echo api answers > /usr/share/nginx/html/api": [
  ""
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/api/": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/api/users": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/apix": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/API": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec deploy/api -- sh -c echo ok > /usr/share/nginx/html/status": [
  ""
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/status": [
  "ok"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/status/": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/status/x": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/status?a=1": [
  "ok"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/docs": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 --header Host: shop.example http://traefik.kube-system/docs/": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- -T 3 http://docs": [
  "<HTTPD PAGE>"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[*].path}": [
  "/ /api /status /docs"
 ],
 "get ingress shop -o jsonpath={range .spec.rules[0].http.paths[*]}{.path}{\" \"}{.pathType}{\" \"}{.backend.service.name}{\"\\n\"}{end}": [
  "/ Prefix shop\n/api Prefix api\n/status Exact api\n/docs Prefix docs"
 ],
 "apply -f /tmp/b1.yaml": [
  "The Ingress \"b1\" is invalid: spec.rules[0].http.paths[0].pathType: Required value: pathType must be specified"
 ],
 "apply -f /tmp/b2.yaml": [
  "The Ingress \"b2\" is invalid: spec.rules[0].http.paths[0].path: Invalid value: \"api\": must be an absolute path"
 ],
 "apply -f /tmp/b3.yaml": [
  "The Ingress \"b3\" is invalid: spec.rules[0].http.paths[0].pathType: Unsupported value: \"prefix\": supported values: \"Exact\", \"ImplementationSpecific\", \"Prefix\""
 ],
 "apply -f /tmp/b4.yaml": [
  "The Ingress \"b4\" is invalid: spec.rules[0].http.paths[0].backend: Invalid value: \"\": resource or service backend is required"
 ],
 "apply -f /tmp/b5.yaml": [
  "The Ingress \"b5\" is invalid: spec.rules[0].http.paths[0].backend: Required value: port name or number is required"
 ],
 "apply -f /tmp/b6.yaml": [
  "The Ingress \"b6\" is invalid: spec.rules[0].host: Invalid value: \"http://shop.example\": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')"
 ],
 "apply -f /tmp/b7.yaml": [
  "The Ingress \"b7\" is invalid: spec.rules[0].host: Invalid value: \"shop.example:8080\": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')"
 ],
 "apply -f /tmp/b8.yaml": [
  "Error from server (BadRequest): error when creating \"/tmp/b8.yaml\": Ingress in version \"v1\" cannot be handled as a Ingress: strict decoding error: unknown field \"spec.rules[0].http.paths[0].backend.serviceName\", unknown field \"spec.rules[0].http.paths[0].backend.servicePort\""
 ],
 "apply -f /tmp/b9.yaml": [
  "ingress.networking.k8s.io/b9 created"
 ],
 "get ingress b9": [
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nb9     traefik   shop.example   172.17.0.2   80      0s"
 ],
 "describe ingress b9": [
  "Name:             b9\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host        Path  Backends\n  ----        ----  --------\n  *           *     <default>\nAnnotations:  <none>\nEvents:       <none>"
 ],
 "delete ingress b9": [
  "ingress.networking.k8s.io \"b9\" deleted from default namespace"
 ],
 "apply -f /tmp/b10.yaml": [
  "The Ingress \"b10\" is invalid: spec: Invalid value: null: either `defaultBackend` or `rules` must be specified"
 ],
 "apply -f /tmp/b11.yaml": [
  "The Ingress \"b11\" is invalid: spec.rules[0].http.paths[0].backend: Invalid value: \"\": cannot set both port name & port number"
 ],
 "apply -f /tmp/b12.yaml": [
  "The Ingress \"b12\" is invalid: spec.rules[0].http.paths[0].path: Invalid value: \"\": must be an absolute path"
 ],
 "get ingress b12 -o jsonpath={.spec.rules[0].http.paths[0].path}": [
  "Error from server (NotFound): ingresses.networking.k8s.io \"b12\" not found"
 ],
 "delete ingress b12": [
  "Error from server (NotFound): ingresses.networking.k8s.io \"b12\" not found"
 ],
 "apply -f /tmp/b13.yaml": [
  "The Ingress \"b13\" is invalid: spec.rules[0].http.paths[0].path: Invalid value: \"\": must be an absolute path"
 ],
 "apply -f /tmp/b14.yaml": [
  "ingress.networking.k8s.io/b14 created"
 ],
 "get ingress b14": [
  "NAME   CLASS     HOSTS            ADDRESS      PORTS   AGE\nb14    traefik   *.shop.example   172.17.0.2   80      0s"
 ],
 "delete ingress b14": [
  "ingress.networking.k8s.io \"b14\" deleted from default namespace"
 ],
 "apply -f /tmp/b15.yaml": [
  "The Ingress \"b15\" is invalid: spec.rules[0].http.paths[0].backend.service.name: Invalid value: \"Shop\": a DNS-1035 label must consist of lower case alphanumeric characters or '-', start with an alphabetic character, and end with an alphanumeric character (e.g. 'my-name',  or 'abc-123', regex used for validation is '[a-z]([-a-z0-9]*[a-z0-9])?')"
 ],
 "apply -f /tmp/b16.yaml": [
  "Error from server (BadRequest): error when creating \"/tmp/b16.yaml\": Ingress in version \"v1\" cannot be handled as a Ingress: json: cannot unmarshal string into Go struct field ServiceBackendPort.spec.rules.IngressRuleValue.http.paths.backend.service.port.number of type int32"
 ],
 "apply -f /tmp/b17.yaml": [
  "Error from server (BadRequest): error when creating \"/tmp/b17.yaml\": Ingress in version \"v1\" cannot be handled as a Ingress: json: cannot unmarshal number into Go struct field IngressServiceBackend.spec.rules.IngressRuleValue.http.paths.backend.service.port of type v1.ServiceBackendPort"
 ],
 "apply -f /tmp/b18.yaml": [
  "The Ingress \"b18\" is invalid: spec.rules[0].host: Invalid value: \"10.0.0.1\": must be a DNS name, not an IP address"
 ],
 "apply -f /tmp/old.yaml": [
  "error: resource mapping not found for name: \"shop\" namespace: \"\" from \"/tmp/old.yaml\": no matches for kind \"Ingress\" in version \"extensions/v1beta1\"\nensure CRDs are installed first"
 ],
 "apply -f /tmp/old2.yaml": [
  "error: resource mapping not found for name: \"shop\" namespace: \"\" from \"/tmp/old2.yaml\": no matches for kind \"Ingress\" in version \"networking.k8s.io/v1beta1\"\nensure CRDs are installed first"
 ],
 "apply -f /tmp/old3.yaml": [
  "error: resource mapping not found for name: \"shop\" namespace: \"\" from \"/tmp/old3.yaml\": no matches for kind \"Ingress\" in version \"v1\"\nensure CRDs are installed first"
 ],
 "apply -f /tmp/c1.yaml": [
  "ingress.networking.k8s.io/ghost created"
 ],
 "describe ingress ghost": [
  "Name:             ghost\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host           Path  Backends\n  ----           ----  --------\n  ghost.example  \n                 /   nope:80 (<error: services \"nope\" not found>)\nAnnotations:     <none>\nEvents:          <none>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: ghost.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "<HTTPD PAGE>"
 ],
 "create service clusterip empty --tcp=80:80": [
  "service/empty created"
 ],
 "apply -f /tmp/c2.yaml": [
  "ingress.networking.k8s.io/empty created"
 ],
 "describe ingress empty": [
  "Name:             empty\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host           Path  Backends\n  ----           ----  --------\n  empty.example  \n                 /   empty:80 ()\nAnnotations:     <none>\nEvents:          <none>"
 ],
 "get endpoints empty": [
  "Warning: v1 Endpoints is deprecated in v1.33+; use discovery.k8s.io/v1 EndpointSlice\nNAME    ENDPOINTS   AGE\nempty   <none>      5s"
 ],
 "exec client -- wget -qO- -T 3 --header Host: empty.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 503 Service Unavailable\ncommand terminated with exit code 1"
 ],
 "apply -f /tmp/c3.yaml": [
  "ingress.networking.k8s.io/port created"
 ],
 "describe ingress port": [
  "Name:             port\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  port.example  \n                /   shop:8080 (10.42.0.8:80,10.42.0.7:80)\nAnnotations:    <none>\nEvents:         <none>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: port.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "apply -f /tmp/c4.yaml": [
  "ingress.networking.k8s.io/named created"
 ],
 "describe ingress named": [
  "Name:             named\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host           Path  Backends\n  ----           ----  --------\n  named.example  \n                 /   shop:http (10.42.0.8:80,10.42.0.7:80)\nAnnotations:     <none>\nEvents:          <none>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: named.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "get svc shop -o jsonpath={.spec.ports[0].name}": [
  ""
 ],
 "scale deployment shop --replicas=0": [
  "deployment.apps/shop scaled"
 ],
 "get endpoints shop": [
  "Warning: v1 Endpoints is deprecated in v1.33+; use discovery.k8s.io/v1 EndpointSlice\nNAME   ENDPOINTS   AGE\nshop   <none>      114s"
 ],
 "scale deployment shop --replicas=2": [
  "deployment.apps/shop scaled"
 ],
 "apply -f /tmp/c5.yaml": [
  "ingress.networking.k8s.io/other created"
 ],
 "get ingress other": [
  "NAME    CLASS   HOSTS           ADDRESS   PORTS   AGE\nother   nginx   other.example             80      6s"
 ],
 "describe ingress other": [
  "Name:             other\nLabels:           <none>\nNamespace:        default\nAddress:          \nIngress Class:    nginx\nDefault backend:  <default>\nRules:\n  Host           Path  Backends\n  ----           ----  --------\n  other.example  \n                 /   shop:80 (10.42.0.13:80,10.42.0.12:80)\nAnnotations:     <none>\nEvents:          <none>"
 ],
 "get ingress other -o jsonpath={.status}": [
  "{\"loadBalancer\":{}}"
 ],
 "apply -f /tmp/c6.yaml": [
  "ingress.networking.k8s.io/noclass created"
 ],
 "get ingress noclass": [
  "NAME      CLASS     HOSTS             ADDRESS      PORTS   AGE\nnoclass   traefik   noclass.example   172.17.0.2   80      6s"
 ],
 "get ingress noclass -o jsonpath={.spec.ingressClassName}": [
  "traefik"
 ],
 "exec client -- wget -qO- -T 3 --header Host: noclass.example http://traefik.kube-system": [
  "<NGINX PAGE>"
 ],
 "create ingress viacreate --rule=viacreate.example/*=shop:80": [
  "ingress.networking.k8s.io/viacreate created"
 ],
 "get ingress viacreate": [
  "NAME        CLASS     HOSTS               ADDRESS      PORTS   AGE\nviacreate   traefik   viacreate.example   172.17.0.2   80      5s"
 ],
 "get ingress viacreate -o jsonpath={.spec.ingressClassName}": [
  "traefik"
 ],
 "get ingress -o wide": [
  "NAME        CLASS     HOSTS               ADDRESS      PORTS   AGE\nempty       traefik   empty.example       172.17.0.2   80      52s\nghost       traefik   ghost.example       172.17.0.2   80      59s\nnamed       traefik   named.example       172.17.0.2   80      40s\nnoclass     traefik   noclass.example     172.17.0.2   80      12s\nother       nginx     other.example                    80      19s\nport        traefik   port.example        172.17.0.2   80      46s\nshop        traefik   shop.example        172.17.0.2   80      95s\nshort       traefik   shop.example        172.17.0.2   80      96s\nviacreate   traefik   viacreate.example   172.17.0.2   80      5s"
 ],
 "create namespace staging": [
  "namespace/staging created"
 ],
 "-n staging create ingress shop --rule=staging.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "-n staging get ingress": [
  "NAME   CLASS     HOSTS             ADDRESS      PORTS   AGE\nshop   traefik   staging.example   172.17.0.2   80      5s"
 ],
 "-n staging describe ingress shop": [
  "Name:             shop\nLabels:           <none>\nNamespace:        staging\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host             Path  Backends\n  ----             ----  --------\n  staging.example  \n                   /   shop:80 (<error: services \"shop\" not found>)\nAnnotations:       <none>\nEvents:            <none>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: staging.example http://traefik.kube-system": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "get ingress --all-namespaces": [
  "NAMESPACE   NAME        CLASS     HOSTS               ADDRESS      PORTS   AGE\ndefault     empty       traefik   empty.example       172.17.0.2   80      59s\ndefault     ghost       traefik   ghost.example       172.17.0.2   80      66s\ndefault     named       traefik   named.example       172.17.0.2   80      47s\ndefault     noclass     traefik   noclass.example     172.17.0.2   80      19s\ndefault     other       nginx     other.example                    80      26s\ndefault     port        traefik   port.example        172.17.0.2   80      53s\ndefault     shop        traefik   shop.example        172.17.0.2   80      102s\ndefault     short       traefik   shop.example        172.17.0.2   80      103s\ndefault     viacreate   traefik   viacreate.example   172.17.0.2   80      12s\nstaging     shop        traefik   staging.example     172.17.0.2   80      6s"
 ],
 "delete namespace staging --wait=false": [
  "namespace \"staging\" deleted"
 ],
 "apply -f /tmp/d1.yaml": [
  "ingress.networking.k8s.io/hosts created"
 ],
 "get ingress hosts": [
  "NAME    CLASS     HOSTS                                       ADDRESS      PORTS   AGE\nhosts   traefik   a.example,b.example,c.example + 1 more...   172.17.0.2   80      5s"
 ],
 "describe ingress hosts": [
  "Name:             hosts\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host        Path  Backends\n  ----        ----  --------\n  a.example   \n              /   shop:80 (10.42.0.13:80,10.42.0.12:80)\n  b.example   \n              /   api:80 (10.42.0.10:80)\n  c.example   \n              /   docs:80 (10.42.0.11:80)\n  d.example   \n              /   docs:80 (10.42.0.11:80)\nAnnotations:  <none>\nEvents:       <none>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: c.example http://traefik.kube-system": [
  "<HTTPD PAGE>"
 ],
 "delete ingress hosts": [
  "ingress.networking.k8s.io \"hosts\" deleted from default namespace"
 ],
 "apply -f /tmp/d2.yaml": [
  "ingress.networking.k8s.io/catchall created"
 ],
 "get ingress catchall": [
  "NAME       CLASS     HOSTS   ADDRESS   PORTS   AGE\ncatchall   traefik   *                 80      6s"
 ],
 "describe ingress catchall": [
  "Name:             catchall\nLabels:           <none>\nNamespace:        default\nAddress:          \nIngress Class:    traefik\nDefault backend:  docs:80 (10.42.0.11:80)\nRules:\n  Host        Path  Backends\n  ----        ----  --------\n  *           *     docs:80 (10.42.0.11:80)\nAnnotations:  <none>\nEvents:       <none>"
 ],
 "exec client -- wget -qO- -T 3 --header Host: anything.example http://traefik.kube-system": [
  "<HTTPD PAGE>"
 ],
 "delete ingress catchall": [
  "ingress.networking.k8s.io \"catchall\" deleted from default namespace"
 ],
 "apply -f /tmp/d3.yaml": [
  "ingress.networking.k8s.io/anyhost created"
 ],
 "get ingress anyhost": [
  "NAME      CLASS     HOSTS   ADDRESS      PORTS   AGE\nanyhost   traefik   *       172.17.0.2   80      5s"
 ],
 "describe ingress anyhost": [
  "Name:             anyhost\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host        Path  Backends\n  ----        ----  --------\n  *           \n              /docs   docs:80 (10.42.0.11:80)\nAnnotations:  <none>\nEvents:       <none>"
 ],
 "exec client -- wget -qO- -T 3 http://traefik.kube-system/docs": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "delete ingress anyhost": [
  "ingress.networking.k8s.io \"anyhost\" deleted from default namespace"
 ],
 "apply -f /tmp/d4.yaml": [
  "ingress.networking.k8s.io/secure created"
 ],
 "get ingress secure": [
  "NAME     CLASS     HOSTS            ADDRESS      PORTS     AGE\nsecure   traefik   secure.example   172.17.0.2   80, 443   5s"
 ],
 "describe ingress secure": [
  "Name:             secure\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nTLS:\n  secure-tls terminates secure.example\nRules:\n  Host            Path  Backends\n  ----            ----  --------\n  secure.example  \n                  /   shop:80 (10.42.0.13:80,10.42.0.12:80)\nAnnotations:      <none>\nEvents:           <none>"
 ],
 "delete ingress secure": [
  "ingress.networking.k8s.io \"secure\" deleted from default namespace"
 ],
 "create ingress twin --rule=shop.example/*=docs:80": [
  "ingress.networking.k8s.io/twin created"
 ],
 "delete ingress twin": [
  "ingress.networking.k8s.io \"twin\" deleted from default namespace"
 ],
 "delete svc api": [
  "service \"api\" deleted from default namespace"
 ],
 "delete ingress --all": [
  "ingress.networking.k8s.io \"empty\" deleted from default namespace\ningress.networking.k8s.io \"ghost\" deleted from default namespace\ningress.networking.k8s.io \"named\" deleted from default namespace\ningress.networking.k8s.io \"noclass\" deleted from default namespace\ningress.networking.k8s.io \"other\" deleted from default namespace\ningress.networking.k8s.io \"port\" deleted from default namespace\ningress.networking.k8s.io \"shop\" deleted from default namespace\ningress.networking.k8s.io \"short\" deleted from default namespace\ningress.networking.k8s.io \"viacreate\" deleted from default namespace"
 ],
 "delete ing shop": [
  "Error from server (NotFound): ingresses.networking.k8s.io \"shop\" not found"
 ]
};
// The second run, same day: 150 commands, the lessons as they are taught.
export const REAL_B = {
 "get ingressclass": [
  "NAME      CONTROLLER                      PARAMETERS   AGE\ntraefik   traefik.io/ingress-controller   <none>       26s"
 ],
 "get ingressclasses": [
  "NAME      CONTROLLER                      PARAMETERS   AGE\ntraefik   traefik.io/ingress-controller   <none>       26s"
 ],
 "get ingressclass traefik -o jsonpath={.metadata.annotations.ingressclass\\.kubernetes\\.io/is-default-class}": [
  "true"
 ],
 "create ingress shop --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created"
 ],
 "get ingress": [
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      0s",
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      10s",
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      0s",
  "NAME   CLASS     HOSTS                      ADDRESS      PORTS   AGE\nshop   traefik   shop.example,api.example   172.17.0.2   80      0s",
  "NAME   CLASS     HOSTS          ADDRESS      PORTS   AGE\nshop   traefik   shop.example   172.17.0.2   80      10s",
  "NAME   CLASS   HOSTS          ADDRESS   PORTS   AGE\nshop   nginx   shop.example             80      10s",
  "NAME   CLASS     HOSTS          ADDRESS   PORTS   AGE\nshop   default   shop.example             80      0s",
  "NAME   CLASS     HOSTS         ADDRESS      PORTS   AGE\nshop   traefik   old.example   172.17.0.2   80      11s"
 ],
 "describe ingress/shop": [
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /   shop:80 (10.42.0.7:80)\nAnnotations:    <none>\nEvents:         <none>"
 ],
 "get ingress shop -o jsonpath={.spec.ingressClassName}": [
  "traefik"
 ],
 "scale ingress shop --replicas=1": [
  "Error from server (NotFound): the server could not find the requested resource"
 ],
 "delete ingress/shop": [
  "ingress.networking.k8s.io \"shop\" deleted from default namespace"
 ],
 "create ingress shop --rule=shop.example=shop:80": [
  "error: rule shop.example=shop:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress shop --rule=shop.example*=shop:80": [
  "error: rule shop.example*=shop:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress shop --rule=shop.example/=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[0].pathType}": [
  "Exact"
 ],
 "delete ingress shop": [
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"shop\" deleted from default namespace"
 ],
 "create ingress shop --class=traefik --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "delete ingress --all": [
  "ingress.networking.k8s.io \"shop\" deleted from default namespace",
  "ingress.networking.k8s.io \"orders\" deleted from default namespace\ningress.networking.k8s.io \"shop\" deleted from default namespace"
 ],
 "delete ingress shop.example": [
  "Error from server (NotFound): ingresses.networking.k8s.io \"shop.example\" not found"
 ],
 "delete -f /tmp/ingress.yaml": [
  "ingress.networking.k8s.io \"shop\" deleted from default namespace"
 ],
 "create -f /tmp/ingress.yaml": [
  "ingress.networking.k8s.io/shop created"
 ],
 "apply /tmp/ingress.yaml": [
  "error: Unexpected args: [/tmp/ingress.yaml]\nSee 'kubectl apply -h' for help and examples"
 ],
 "create ingress ingress.yaml": [
  "error: not enough information provided: every ingress has to either specify a default-backend (which catches all traffic) or a list of rules (which catch specific paths)"
 ],
 "apply -f /tmp/notype.yaml": [
  "The Ingress \"shop\" is invalid: spec.rules[0].http.paths[0].pathType: Required value: pathType must be specified"
 ],
 "create ingress shop --rule=shop.example/*=shop:80 --rule=shop.example/api*=api:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "get ingress shop -o yaml": [
  "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  creationTimestamp: \"2026-12-22T04:20:20Z\"\n  generation: 1\n  name: shop\n  namespace: default\n  resourceVersion: \"731\"\n  uid: 825278be-5632-4757-a9b5-ba5d4aff95a2\nspec:\n  ingressClassName: traefik\n  rules:\n  - host: shop.example\n    http:\n      paths:\n      - backend:\n          service:\n            name: shop\n            port:\n              number: 80\n        path: /\n        pathType: Prefix\n      - backend:\n          service:\n            name: api\n            port:\n              number: 80\n        path: /api\n        pathType: Prefix\nstatus:\n  loadBalancer:\n    ingress:\n    - ip: 172.17.0.2"
 ],
 "create ingress shop --rule=shop.example/api*=api:80 --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "get ingress shop -o jsonpath={.spec.rules[*].host}": [
  "shop.example"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[*].path}": [
  "/api /",
  "/ /api/"
 ],
 "create ingress shop --rule=shop.example/*=shop:80 --rule=shop.example/api=api:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[*].pathType}": [
  "Prefix Exact"
 ],
 "create ingress shop --rule=shop.example/*=shop:80 --rule=shop.example/api/*=api:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "create ingress shop --rule=shop.example/*=shop:80 --rule=api.example/*=api:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "delete -f /tmp/api.yaml": [
  "deployment.apps \"api\" deleted from default namespace\nservice \"api\" deleted from default namespace"
 ],
 "create ingress shop --rule=shop.example/*=shopp:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "describe ingress shop | grep shopp": [
  "                /   shopp:80 (<error: services \"shopp\" not found>)"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].http.paths[0].backend.service.name}": [
  "shopp"
 ],
 "get ingress shop -o jsonpath={.spec.rules[0].host}": [
  "shop.example"
 ],
 "create ingress shop --rule=shopp.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "create ingress shop --rule=shop.example/*=client:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "describe ingress shop | grep shop:80": [
  "                /   shop:80 ()",
  "                /   shop:80 (10.42.0.10:80)",
  "                   /   shop:80 (10.42.0.10:80)",
  "                   /   shop:80 (<error: services \"shop\" not found>)"
 ],
 "create ingress shop --rule=shop.example/*=shop:8080": [
  "ingress.networking.k8s.io/shop created"
 ],
 "describe ingress shop | grep shop:8080": [
  "                /   shop:8080 (10.42.0.10:80)"
 ],
 "create ingress shop --rule=shop.example/*=orders:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "expose deployment api --port=80 --name=orders": [
  "service/orders exposed"
 ],
 "create ingress orders --rule=shop.example/*=api:80": [
  "ingress.networking.k8s.io/orders created"
 ],
 "create ingress shop --class=nginx --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "create ingress shop --class=default --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "create ingress nginx --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/nginx created"
 ],
 "delete ingress nginx": [
  "ingress.networking.k8s.io \"nginx\" deleted from default namespace"
 ],
 "get class": [
  "error: the server doesn't have a resource type \"class\""
 ],
 "create ingress shop --rule=staging.example/*=staging/shop:80": [
  "error: rule staging.example/*=staging/shop:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress shop --rule=staging.example/*=shop.staging:80": [
  "error: rule staging.example/*=shop.staging:80 is invalid and should be in format host/path=svcname:svcport[,tls[=secret]]"
 ],
 "create ingress staging --rule=staging.example/*=shop:80": [
  "ingress.networking.k8s.io/staging created"
 ],
 "delete ingress staging": [
  "ingress.networking.k8s.io \"staging\" deleted from default namespace"
 ],
 "create ingress shop --rule=staging.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created"
 ],
 "create ingress shop -n staging --rule=staging.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "create ingress shop --rule=old.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "get ingress -A": [
  "NAMESPACE   NAME   CLASS     HOSTS             ADDRESS      PORTS   AGE\ndefault     shop   traefik   old.example       172.17.0.2   80      10s\nstaging     shop   traefik   staging.example   172.17.0.2   80      10s"
 ],
 "get ingress -n staging": [
  "NAME   CLASS     HOSTS             ADDRESS      PORTS   AGE\nshop   traefik   staging.example   172.17.0.2   80      11s"
 ],
 "get ingressclass -A": [
  "NAME      CONTROLLER                      PARAMETERS   AGE\ntraefik   traefik.io/ingress-controller   <none>       3m48s"
 ]
};
// The third run, same day: 105 commands — which rule wins when two match, and how soon a change is taken up.
export const REAL_C = {
 "apply -f /tmp/shop.yaml": [
  "deployment.apps/shop created\nservice/shop created"
 ],
 "apply -f /tmp/api.yaml": [
  "deployment.apps/api created\nservice/api created"
 ],
 "apply -f /tmp/status.yaml": [
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created"
 ],
 "exec client -- wget -qO- --header Host: shop.example http://172.17.0.2/status": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "api: ok",
  "api: ok",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "api: ok",
  "api: ok"
 ],
 "apply -f /tmp/healthz.yaml": [
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created"
 ],
 "exec client -- wget -qO- --header Host: shop.example http://172.17.0.2/healthz": [
  "api: healthy",
  "api: healthy",
  "api: healthy",
  "api: healthy",
  "api: healthy",
  "api: healthy"
 ],
 "exec client -- wget -qO- --header Host: shop.example http://172.17.0.2/healthz/": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1"
 ],
 "exec client -- wget -qO- --header Host: shop.example http://172.17.0.2/": [
  "shop: home page",
  "shop: home page",
  "shop: home page",
  "shop: home page",
  "shop: home page",
  "shop: home page"
 ],
 "describe ingress shop": [
  "Name:             shop\nLabels:           <none>\nNamespace:        default\nAddress:          172.17.0.2\nIngress Class:    traefik\nDefault backend:  <default>\nRules:\n  Host          Path  Backends\n  ----          ----  --------\n  shop.example  \n                /          shop:80 (10.42.0.7:80)\n                /healthz   api:80 (10.42.0.8:80)\nAnnotations:    <none>\nEvents:         <none>"
 ],
 "create ingress shop --rule=shop.example/*=shop:80": [
  "ingress.networking.k8s.io/shop created",
  "ingress.networking.k8s.io/shop created"
 ],
 "exec client -- wget -qO- --header Host: shop.example http://172.17.0.2": [
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "shop: home page",
  "shop: home page",
  "shop: home page",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 404 Not Found\ncommand terminated with exit code 1",
  "wget: server returned error: HTTP/1.1 503 Service Unavailable\ncommand terminated with exit code 1",
  "<NGINX PAGE>"
 ],
 "describe ingress shop | grep shop:80": [
  "                /   shop:80 (10.42.0.10:80)"
 ],
 "create ingress shop --rule=shop.example/api*=api:80 --rule=shop.example/api=shop:80": [
  "ingress.networking.k8s.io/shop created"
 ],
 "exec client -- wget -qO- --header Host: shop.example http://172.17.0.2/api": [
  "api: orders",
  "api: orders"
 ],
 "scale pod client --replicas=2": [
  "Error from server (NotFound): the server could not find the requested resource"
 ],
 "scale service shop --replicas=2": [
  "Error from server (NotFound): the server could not find the requested resource"
 ],
 "apply /tmp/shop.yaml": [
  "error: Unexpected args: [/tmp/shop.yaml]\nSee 'kubectl apply -h' for help and examples"
 ],
 "apply": [
  "error: must specify one of -f and -k"
 ],
 "apply -f": [
  "error: flag needs an argument: 'f' in -f\nSee 'kubectl apply --help' for usage."
 ]
};
