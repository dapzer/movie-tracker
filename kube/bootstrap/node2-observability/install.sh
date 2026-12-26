#!/usr/bin/env bash
set -euo pipefail

# Install K3s agent on Node 2 (observability)
# Usage:
#   K3S_URL="https://<node1-ip>:6443" K3S_TOKEN="<token>" NODE_IP="<ip>" ./install.sh

K3S_VERSION="${K3S_VERSION:-v1.32.4+k3s1}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: run this script as root (sudo)." >&2
  exit 1
fi

if [[ -z "${K3S_URL:-}" || -z "${K3S_TOKEN:-}" ]]; then
  echo "Error: K3S_URL and K3S_TOKEN must be set." >&2
  exit 1
fi

echo "[1/3] Ensuring WireGuard kernel module and sysctl limits..."
modprobe wireguard || true
cat <<'EOF' > /etc/sysctl.d/99-k3s-cilium.conf
fs.inotify.max_user_instances = 1024
fs.inotify.max_user_watches = 524288
net.ipv4.ip_forward = 1
net.ipv4.conf.all.rp_filter = 0
net.ipv4.conf.default.rp_filter = 0
EOF
sysctl --system >/dev/null

echo "[2/3] Writing K3s agent configuration..."
mkdir -p /etc/rancher/k3s/config.yaml.d
cp "${SCRIPT_DIR}/config.yaml" /etc/rancher/k3s/config.yaml

if [[ -n "${NODE_IP:-}" || -n "${NODE_EXTERNAL_IP:-}" ]]; then
  {
    [[ -n "${NODE_IP:-}" ]] && echo "node-ip: \"${NODE_IP}\""
    [[ -n "${NODE_EXTERNAL_IP:-}" ]] && echo "node-external-ip: \"${NODE_EXTERNAL_IP}\""
  } > /etc/rancher/k3s/config.yaml.d/10-host.yaml
fi

echo "[3/3] Installing K3s agent (${K3S_VERSION})..."
curl -sfL https://get.k3s.io | \
  INSTALL_K3S_VERSION="${K3S_VERSION}" \
  K3S_URL="${K3S_URL}" \
  K3S_TOKEN="${K3S_TOKEN}" \
  sh -s - agent

echo "Done. Verify node labels and taints from Node 1 with: kubectl get nodes --show-labels"
