#!/usr/bin/env bash
set -euo pipefail

# Local E2E Setup Script
# Mirrors the GitHub Action setup-e2e for local testing
# Usage: ./setup-local.sh [--install-coverage]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../../" && pwd)"

# Default values
REGISTRY="${DOCKER_CICD_CACHE_REGISTRY:?required}"
REGISTRY_USERNAME="${DOCKER_CICD_CACHE_REGISTRY_USERNAME:?required}"
REGISTRY_PASSWORD="${DOCKER_CICD_CACHE_REGISTRY_PASSWORD:?required}"
AEOS_IMAGE_TAG="${AEOS_IMAGE_TAG:-local-test}"
INSTALL_COVERAGE="false"
INSTALL_BROKER="false"
STORAGE_BACKEND="etcd"
PREFETCH_TEST_IMAGES="false"
PREFETCH_ARGO_IMAGES="false"
# Off by default so the standard legs exercise the shipped default. Only the
# dedicated third-party-webhooks job turns this on.
ENABLE_THIRD_PARTY_WEBHOOKS="false"

# Parse arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --install-coverage)
      INSTALL_COVERAGE="true"
      shift
      ;;
    --install-broker)
      INSTALL_BROKER="true"
      shift
      ;;
    --storage-backend)
      STORAGE_BACKEND="$2"
      shift 2
      ;;
    --prefetch-test-images)
      PREFETCH_TEST_IMAGES="true"
      shift
      ;;
    --prefetch-argo-images)
      PREFETCH_ARGO_IMAGES="true"
      shift
      ;;
    --enable-third-party-webhooks)
      ENABLE_THIRD_PARTY_WEBHOOKS="true"
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--install-coverage] [--install-broker] [--storage-backend etcd|postgresql] [--prefetch-test-images] [--prefetch-argo-images] [--enable-third-party-webhooks]"
      echo "  --install-coverage      Install coverage collection components"
      echo "  --install-broker        Install aeos-broker (only needed for tests that use it)"
      echo "  --storage-backend       Storage backend to use (default: etcd)"
      echo "  --prefetch-test-images  Pre-pull chainsaw test images (mock-llm, curl, mockserver, etc.)"
      echo "  --prefetch-argo-images  Pre-pull Argo Workflows images (only needed for jobs that install Argo)"
      echo "  --enable-third-party-webhooks  Set policy.thirdPartyWebhooks.enabled=true on the apiserver (postgresql only)"
      exit 0
      ;;
    *)
      echo "Unknown option: $1"
      exit 1
      ;;
  esac
done

echo "=== Local AEOS E2E Setup ==="
echo "Registry: ${REGISTRY}"
echo "AEOS Image Tag: ${AEOS_IMAGE_TAG}"
echo "Install Coverage: ${INSTALL_COVERAGE}"
echo "Storage Backend: ${STORAGE_BACKEND}"
echo

# Check kubectl context
echo "=== Checking Kubernetes Context ==="
kubectl config current-context
kubectl get nodes
echo

IMAGE_PULL_PIDS=()
echo "=== Pre-pulling AEOS images (background) ==="
for img in \
  "${REGISTRY}/aeos-controller:${AEOS_IMAGE_TAG}" \
  "${REGISTRY}/aeos-completions:${AEOS_IMAGE_TAG}" \
  "${REGISTRY}/aeos-mcp:${AEOS_IMAGE_TAG}"; do
  sudo k3s crictl pull "$img" > /dev/null 2>&1 &
  IMAGE_PULL_PIDS+=($!)
done
if [ "${INSTALL_BROKER}" = "true" ]; then
  sudo k3s crictl pull "${REGISTRY}/aeos-broker:${AEOS_IMAGE_TAG}" > /dev/null 2>&1 &
  IMAGE_PULL_PIDS+=($!)
fi
if [ "${STORAGE_BACKEND}" = "postgresql" ]; then
  # The Postgres backend installs aeos-storage-dev (postgres:16-alpine) and the
  # apiserver schema-migration hook Job during serial --wait helm installs.
  # Prefetch so the pulls overlap the cert-manager/gateway setup that runs first,
  # rather than blocking pod readiness. The aggregated apiserver reuses the
  # already-prefetched aeos-controller image; the migration Job uses the separate
  # aeos-controller-migrate (golang-migrate) image.
  for img in \
    docker.io/postgres:16-alpine \
    docker.io/alpine:3 \
    "${REGISTRY}/aeos-controller-migrate:${AEOS_IMAGE_TAG}"; do
    sudo k3s crictl pull "$img" > /dev/null 2>&1 &
    IMAGE_PULL_PIDS+=($!)
  done
  if [ "${INSTALL_BROKER}" = "true" ]; then
    sudo k3s crictl pull "${REGISTRY}/aeos-broker-migrate:${AEOS_IMAGE_TAG}" > /dev/null 2>&1 &
    IMAGE_PULL_PIDS+=($!)
  fi
fi
if [ "${PREFETCH_TEST_IMAGES}" = "true" ]; then
  echo "=== Pre-pulling test images (background) ==="
  for img in \
    docker.io/curlimages/curl:latest \
    docker.io/mockserver/mockserver:5.15.0 \
    ghcr.io/orange-opensource/hurl:6.1.1 \
    docker.io/python:3.12-bookworm \
    ghcr.io/dwmkerr/mock-llm:0.1.28 \
    ghcr.io/dexidp/dex:v2.45.1; do
    sudo k3s crictl pull "$img" > /dev/null 2>&1 &
    IMAGE_PULL_PIDS+=($!)
  done
fi
if [ "${PREFETCH_ARGO_IMAGES}" = "true" ]; then
  echo "=== Pre-pulling Argo Workflows images (background) ==="
  # Argo image tags track the argo-workflows chart (services/argo-workflows/chart,
  # dep 2.0.13 -> Argo v4.1.5); bump these when that chart is upgraded.
  for img in \
    quay.io/argoproj/workflow-controller:v4.1.5 \
    quay.io/argoproj/argocli:v4.1.5 \
    quay.io/argoproj/argoexec:v4.1.5-nonroot \
    quay.io/argoproj/argo-workflows-crdinstaller:v4.1.5 \
    docker.io/alpine/k8s:1.28.13; do
    sudo k3s crictl pull "$img" > /dev/null 2>&1 &
    IMAGE_PULL_PIDS+=($!)
  done
fi
if [ "${#IMAGE_PULL_PIDS[@]}" -gt 0 ]; then
  echo "Image pulls started (PIDs: ${IMAGE_PULL_PIDS[*]})"
fi

# The Postgres backend (aeos-storage-dev) has no cert-manager dependency — its
# TLS is a Helm-generated self-signed cert — so install it in the background
# now, concurrently with the cert-manager install below, and join before the
# apiserver (which consumes Postgres) needs it. Hides ~26s of serial setup.
PG_SETUP_PID=""
if [ "${STORAGE_BACKEND}" = "postgresql" ]; then
  echo "=== Installing PostgreSQL (aeos-storage-dev, background) ==="
  (
    helm upgrade --install aeos-storage-dev "${REPO_ROOT}/charts/aeos-storage-dev" \
      --namespace aeos-system \
      --create-namespace \
      --set ssl.enabled=true \
      --wait --timeout=120s
    kubectl -n aeos-system wait --for=condition=ready pod -l app=aeos-storage-dev --timeout=120s
    kubectl -n aeos-system get secret aeos-storage-dev-tls -o json | \
      python3 -c "
import sys, json
s = json.load(sys.stdin)
out = {'apiVersion': 'v1', 'kind': 'Secret', 'metadata': {'name': s['metadata']['name'], 'namespace': 'default'}, 'type': s['type'], 'data': s['data']}
print(json.dumps(out))
" | kubectl apply -f -
  ) &
  PG_SETUP_PID=$!
fi

# Install cert-manager if not present
echo "=== Installing cert-manager ==="
if ! helm list -n cert-manager | grep -q cert-manager; then
  helm repo add jetstack https://charts.jetstack.io --force-update
  helm upgrade --install cert-manager jetstack/cert-manager \
    --namespace cert-manager \
    --create-namespace \
    --set crds.enabled=true \
    --set startupapicheck.enabled=false
else
  echo "cert-manager already installed"
fi

# Wait for webhook and cainjector to be fully rolled out before proceeding.
# The webhook must be running before any cert-manager resources (Issuer, Certificate)
# can be created, otherwise Helm will get x509 errors calling the webhook TLS endpoint.
kubectl rollout status deployment/cert-manager-webhook -n cert-manager --timeout=120s
kubectl rollout status deployment/cert-manager-cainjector -n cert-manager --timeout=120s

# Wait for cainjector to populate the webhook's CABundle field. Only needed on first
# install — once the selfsigned-issuer exists it persists across re-deploys.
if ! kubectl get issuer selfsigned-issuer -n aeos-system > /dev/null 2>&1; then
  echo "Waiting for cert-manager webhook CABundle..."
  until kubectl get mutatingwebhookconfiguration cert-manager-webhook -o jsonpath='{.webhooks[0].clientConfig.caBundle}' 2>/dev/null | grep -q .; do sleep 2; done
fi

echo "=== Installing Gateway API CRDs ==="
kubectl apply -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.3.0/standard-install.yaml

if [ "${INSTALL_BROKER}" = "true" ]; then
  echo "=== Pre-creating aeos-config-broker ConfigMap ==="
  kubectl create namespace default 2>/dev/null || true
  kubectl apply -f - <<'BROKER_CM_EOF'
apiVersion: v1
kind: ConfigMap
metadata:
  name: aeos-config-broker
  namespace: default
  labels:
    app.kubernetes.io/managed-by: Helm
  annotations:
    meta.helm.sh/release-name: aeos-broker
    meta.helm.sh/release-namespace: default
data:
  enabled: "true"
  serviceRef: |
    name: aeos-broker
    port: "http"
BROKER_CM_EOF
fi

if [ -n "${PG_SETUP_PID}" ]; then
  echo "=== Waiting for background PostgreSQL setup ==="
  if ! wait "${PG_SETUP_PID}"; then
    echo "ERROR: background PostgreSQL setup failed" >&2
    exit 1
  fi
fi

BROKER_PID=""

echo "=== Installing AEOS Controller ==="
cd "${REPO_ROOT}/aeos"

HELM_ARGS=(
  --namespace aeos-system
  --create-namespace
  --wait --timeout=300s
  --set controllerManager.container.image.repository="${REGISTRY}/aeos-controller"
  --set controllerManager.container.image.tag="${AEOS_IMAGE_TAG}"
  --set controllerManager.container.image.pullPolicy=IfNotPresent
  --set rbac.enable=true
  --set rbac.impersonation.enabled=true
)

if [ "${STORAGE_BACKEND}" = "postgresql" ]; then
  HELM_ARGS+=(
    --set storage.backend=postgresql
  )
fi

if [ "${INSTALL_COVERAGE}" = "true" ]; then
  echo "=== Including coverage collection in Helm install ==="
  kubectl create namespace aeos-system 2>/dev/null || true
  kubectl -n aeos-system apply -f "${SCRIPT_DIR}/coverage-pvc.yaml" || echo "Coverage PVC may already exist"
  HELM_ARGS+=(
    --set controllerManager.container.env.GOCOVERDIR=/workspace/coverage
    --set 'controllerManager.extraVolumeMounts[0].name=coverage-volume'
    --set 'controllerManager.extraVolumeMounts[0].mountPath=/workspace/coverage'
    --set 'controllerManager.extraVolumes[0].name=coverage-volume'
    --set 'controllerManager.extraVolumes[0].persistentVolumeClaim.claimName=coverage-data'
  )
fi

if [ "${STORAGE_BACKEND}" = "postgresql" ]; then
  echo "=== Installing Aeos API Server (PostgreSQL aggregated API) ==="
  helm upgrade --install aeos-apiserver ./dist/chart-apiserver \
    --namespace aeos-system \
    --create-namespace \
    --wait --timeout=300s \
    --set image.repository="${REGISTRY}/aeos-controller" \
    --set image.tag="${AEOS_IMAGE_TAG}" \
    --set image.pullPolicy=IfNotPresent \
    --set migrate.image.repository="${REGISTRY}/aeos-controller-migrate" \
    --set migrate.image.tag="${AEOS_IMAGE_TAG}" \
    --set migrate.image.pullPolicy=IfNotPresent \
    --set postgresql.host=aeos-storage-dev \
    --set postgresql.user=aeos_runtime \
    --set postgresql.passwordSecretName=aeos-storage-dev-runtime-password \
    --set postgresql.migration.user=postgres \
    --set postgresql.migration.passwordSecretName=aeos-storage-dev-password \
    --set postgresql.sslMode=verify-full \
    --set postgresql.sslSecretName=aeos-storage-dev-tls \
    --set postgresql.sslRootCertKey=ca.crt \
    --set policy.thirdPartyWebhooks.enabled="${ENABLE_THIRD_PARTY_WEBHOOKS}"
fi

echo "=== Installing AEOS Completions (background) ==="
helm upgrade --install aeos-completions ./executors/completions/chart \
  --namespace aeos-system \
  --create-namespace \
  --wait --timeout=300s \
  --set image.repository="${REGISTRY}/aeos-completions" \
  --set image.tag="${AEOS_IMAGE_TAG}" \
  --set image.pullPolicy=IfNotPresent &
AEOS_COMPLETIONS_PID=$!

helm upgrade --install aeos-controller ./dist/chart "${HELM_ARGS[@]}"

if [ "${INSTALL_BROKER}" = "true" ]; then
  echo "=== Installing AEOS Broker (background) ==="
  BROKER_HELM_ARGS=(
    --namespace default
    --create-namespace
    --set app.image.repository="${REGISTRY}/aeos-broker"
    --set app.image.tag="${AEOS_IMAGE_TAG}"
    --set app.image.pullPolicy=IfNotPresent
    --set restartController.enabled=false
    --wait --timeout=300s
  )
  if [ "${STORAGE_BACKEND}" = "postgresql" ]; then
    POSTGRES_PASSWORD=$(kubectl -n aeos-system get secret aeos-storage-dev-password \
      -o jsonpath='{.data.password}' | base64 -d)
    BROKER_HELM_ARGS+=(
      --set backends.message=postgres
      --set backends.event=postgres
      --set backends.sessions=postgres
      --set "database.url=postgres://postgres:${POSTGRES_PASSWORD}@aeos-storage-dev.aeos-system.svc.cluster.local:5432/aeos?sslmode=verify-full"
      --set "database.migrateUrl=postgres://postgres:${POSTGRES_PASSWORD}@aeos-storage-dev.aeos-system.svc.cluster.local:5432/aeos?sslmode=verify-full&sslrootcert=/etc/pg-ssl/ca.crt"
      --set database.tls.enabled=true
      --set database.tls.secretName=aeos-storage-dev-tls
      --set database.tls.mountPath=/etc/pg-ssl
      --set migrate.image.repository="${REGISTRY}/aeos-broker-migrate"
      --set migrate.image.tag="${AEOS_IMAGE_TAG}"
    )
    # The chart's Memory template does a `lookup` against aeos.pankajpatel-123.github.io/v1alpha1,
    # which on this backend is served by the aggregated aeos-apiserver rather than a
    # native CRD. Its Deployment rollout finishing (waited on above) doesn't guarantee
    # the aggregation layer has already marked the APIService Available, so wait for
    # that explicitly before the chart renders.
    kubectl wait --for=condition=Available apiservice v1alpha1.aeos.pankajpatel-123.github.io --timeout=120s
  fi
  helm upgrade --install aeos-broker "${REPO_ROOT}/services/aeos-broker/chart" \
    "${BROKER_HELM_ARGS[@]}" &
  BROKER_PID=$!
fi

# Verify cert-manager issued the webhook certificate end-to-end. rollout status +
# CABundle checks above confirm pods are running and the webhook config is patched,
# but don't catch issuance failures (e.g. broken RBAC, controller errors). This
# ensures the webhook is serving valid TLS before any further Helm calls.
kubectl wait --for=condition=Ready certificate/serving-cert -n aeos-system --timeout=60s

echo "=== Waiting for AEOS Completions ==="
wait "${AEOS_COMPLETIONS_PID}"

echo "=== Waiting for Aeos Deployments ==="
kubectl -n aeos-system wait --for=condition=available --timeout=300s deployment/aeos-controller
if [ "${STORAGE_BACKEND}" = "postgresql" ]; then
  kubectl -n aeos-system wait --for=condition=available --timeout=300s deployment/aeos-apiserver
  kubectl wait --for=condition=Available apiservice v1alpha1.aeos.pankajpatel-123.github.io --timeout=120s
  kubectl wait --for=condition=Available apiservice v1prealpha1.aeos.pankajpatel-123.github.io --timeout=120s 2>/dev/null || true
fi

if [ -n "${BROKER_PID}" ]; then
  echo "=== Waiting for AEOS Broker ==="
  wait "${BROKER_PID}"
  if [ "${STORAGE_BACKEND}" = "postgresql" ]; then
    kubectl rollout status deployment/aeos-broker -n default --timeout=120s
  fi
fi

if [ "${#IMAGE_PULL_PIDS[@]}" -gt 0 ]; then
  echo "=== Waiting for image pre-pulls to complete ==="
  for pid in "${IMAGE_PULL_PIDS[@]}"; do
    wait "$pid" || echo "Warning: image pull PID $pid failed"
  done
  echo "Image pre-pulls done"
fi

echo
echo "=== Setup Complete! ==="
echo "AEOS is now running in your k3d cluster."
echo "You can verify with:"
echo "  kubectl -n aeos-system get pods"
echo "  kubectl -n aeos-system logs deployment/aeos-controller"