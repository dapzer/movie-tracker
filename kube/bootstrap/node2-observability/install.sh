#!/usr/bin/env bash
set -euo pipefail

# Install and configure K3s agent on Node 2 (observability)
# Usage:
#   sudo K3S_URL="https://<node1-ip>:6443" \
#     K3S_TOKEN="<token>" \
#     NODE_IP="<node2-ip>" \
#     ./install.sh
#
# Optional env vars:
#   NODE_EXTERNAL_IP       (if NODE_IP is a private IP)
#   PEER_NODE_IPS          (comma-separated peer IPs; auto-derived from K3S_URL if it is an IP)
#   K3S_VERSION            (default: v1.32.4+k3s1)
#   ENABLE_UFW             (default: true; set false if managed by a cloud firewall)
#   SSH_PORT               (default: 22)
#   FORCE_K3S_INSTALL      (default: false)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=../common.sh
source "${SCRIPT_DIR}/../common.sh"

require_root

if [[ -z "${K3S_URL:-}" || -z "${K3S_TOKEN:-}" ]]; then
  echo "Error: K3S_URL and K3S_TOKEN must be set." >&2
  exit 1
fi

if [[ -z "${PEER_NODE_IPS}" && "${ENABLE_UFW}" == "true" ]]; then
  derived_server_host="$(extract_host_from_url "${K3S_URL}")"
  if is_ip_or_cidr "${derived_server_host}"; then
    PEER_NODE_IPS="${derived_server_host}"
  fi
fi

echo "[1/5] Ensuring base OS packages..."
install_base_packages

echo "[2/5] Configuring WireGuard/Cilium kernel modules and sysctl limits..."
configure_kernel_and_sysctl

echo "[3/5] Configuring UFW firewall (agent)..."
configure_ufw "agent"

echo "[4/5] Writing K3s agent configuration..."
write_k3s_configs "${SCRIPT_DIR}/config.yaml" "false"

echo "[5/5] Ensuring K3s agent (${K3S_VERSION})..."
if k3s_install_needed "k3s-agent"; then
  curl -sfL https://get.k3s.io | \
    INSTALL_K3S_VERSION="${K3S_VERSION}" \
    K3S_URL="${K3S_URL}" \
    K3S_TOKEN="${K3S_TOKEN}" \
    sh -s - agent
elif [[ "${K3S_CONFIG_CHANGED}" == "true" ]]; then
  echo "K3s ${K3S_VERSION} already installed; restarting k3s-agent to apply config changes..."
  systemctl restart k3s-agent
else
  echo "K3s ${K3S_VERSION} already installed and config unchanged; ensuring service is active..."
  systemctl enable --now k3s-agent >/dev/null
fi

echo "Done. Verify node labels and taints from Node 1 with: kubectl get nodes --show-labels"
