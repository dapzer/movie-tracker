#!/usr/bin/env bash
set -euo pipefail

# Bootstrap cluster core components in order:
#   1. Cilium CNI (WireGuard + kube-proxy replacement)
#   2. local-path-retain StorageClass
#   3. Argo CD namespace + SOPS age private key Secret
#   4. Argo CD Helm release (with KSOPS initContainer)
#   5. Argo CD Root App-of-Apps
#
# Required env vars:
#   K8S_API_HOST        - Node 1 IP/hostname reachable by pods for Cilium kubeProxyReplacement
#   SOPS_AGE_KEY_FILE   - Path to private age key (never commit to Git)
#
# Optional env vars:
#   CILIUM_VERSION      (default: 1.20.6)
#   ARGOCD_VERSION      (default: 10.20.12)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KUBE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

CILIUM_VERSION="${CILIUM_VERSION:-1.20.6}"
ARGOCD_VERSION="${ARGOCD_VERSION:-10.20.12}"

for cmd in helm kubectl; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "Error: '${cmd}' is required but not found in PATH." >&2
    exit 1
  fi
done

if [[ -z "${K8S_API_HOST:-}" ]]; then
  echo "Error: K8S_API_HOST must be set (Node 1 IP or DNS name)." >&2
  exit 1
fi

if [[ -z "${SOPS_AGE_KEY_FILE:-}" || ! -f "${SOPS_AGE_KEY_FILE}" ]]; then
  echo "Error: SOPS_AGE_KEY_FILE must point to a valid local age key file." >&2
  exit 1
fi

if ! kubectl cluster-info >/dev/null 2>&1; then
  echo "Error: kubectl cannot reach the cluster. Check KUBECONFIG and API connectivity." >&2
  exit 1
fi

echo "[1/5] Installing Cilium CNI (${CILIUM_VERSION})..."
helm upgrade --install cilium oci://quay.io/cilium/charts/cilium \
  --version "${CILIUM_VERSION}" \
  --namespace kube-system \
  --values "${KUBE_DIR}/infrastructure/cilium/values.yaml" \
  --set "k8sServiceHost=${K8S_API_HOST}" \
  --set "k8sServicePort=6443" \
  --wait

echo "[2/5] Applying local-path-retain StorageClass..."
kubectl apply -f "${SCRIPT_DIR}/storage/local-path-retain.yaml"

echo "[3/5] Creating argocd namespace and sops-age Secret..."
kubectl create namespace argocd --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic sops-age \
  --namespace argocd \
  --from-file=keys.txt="${SOPS_AGE_KEY_FILE}" \
  --dry-run=client -o yaml | kubectl apply -f -

echo "[4/5] Installing Argo CD (${ARGOCD_VERSION})..."
helm repo add argo https://argoproj.github.io/argo-helm --force-update
helm upgrade --install argocd argo/argo-cd \
  --version "${ARGOCD_VERSION}" \
  --namespace argocd \
  --values "${KUBE_DIR}/infrastructure/argocd/values.yaml" \
  --wait

echo "[5/5] Applying Argo CD Root App-of-Apps..."
kubectl apply -f "${KUBE_DIR}/argocd/root-app.yaml"

echo "Cluster bootstrap complete."
echo "Check Argo CD applications: kubectl get applications -n argocd"
