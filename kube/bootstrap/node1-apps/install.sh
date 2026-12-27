#!/usr/bin/env bash
set -euo pipefail

# Install and configure K3s server on Node 1 (apps + control-plane)
# Usage:
#   sudo NODE_IP="<node1-ip>" \
#     NODE_EXTERNAL_IP="<node1-public-ip>" \
#     TLS_SAN="<node1-public-ip>" \
#     PEER_NODE_IPS="<node2-ip>" \
#     ./install.sh
#
# Optional env vars:
#   K3S_VERSION            (default: v1.32.4+k3s1)
#   ENABLE_UFW             (default: true; set false if managed by a cloud firewall)
#   SSH_PORT               (default: 22)
#   K8S_API_ALLOWED_CIDRS  (default: 0.0.0.0/0; comma-separated CIDRs for 6443/tcp)
#   FORCE_K3S_INSTALL      (default: false)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=../common.sh
source "${SCRIPT_DIR}/../common.sh"

require_root

echo "[1/5] Ensuring base OS packages..."
install_base_packages

echo "[2/5] Configuring WireGuard/Cilium kernel modules and sysctl limits..."
configure_kernel_and_sysctl

echo "[3/5] Configuring UFW firewall (server)..."
configure_ufw "server"

echo "[4/5] Writing K3s server configuration..."
write_k3s_configs "${SCRIPT_DIR}/config.yaml" "true"

echo "[5/5] Ensuring K3s server (${K3S_VERSION})..."
if k3s_install_needed "k3s"; then
  curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION="${K3S_VERSION}" sh -s - server
elif [[ "${K3S_CONFIG_CHANGED}" == "true" ]]; then
  echo "K3s ${K3S_VERSION} already installed; restarting k3s to apply config changes..."
  systemctl restart k3s
else
  echo "K3s ${K3S_VERSION} already installed and config unchanged; ensuring service is active..."
  systemctl enable --now k3s >/dev/null
fi

echo "Done."
echo "Node 1 will remain NotReady until Cilium CNI is installed via bootstrap-cluster.sh."
echo "Join token path: /var/lib/rancher/k3s/server/node-token"
