#!/usr/bin/env bash
set -euo pipefail

# Install K3s server on Node 1 (apps + control-plane)
# Usage:
#   NODE_IP="<ip>" NODE_EXTERNAL_IP="<public_ip>" TLS_SAN="<ip_or_dns>" ./install.sh

K3S_VERSION="${K3S_VERSION:-v1.32.4+k3s1}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: run this script as root (sudo)." >&2
  exit 1
fi

echo "[1/4] Ensuring WireGuard kernel module and sysctl limits..."
modprobe wireguard || true
cat <<'EOF' > /etc/sysctl.d/99-k3s-cilium.conf
fs.inotify.max_user_instances = 1024
fs.inotify.max_user_watches = 524288
net.ipv4.ip_forward = 1
net.ipv4.conf.all.rp_filter = 0
net.ipv4.conf.default.rp_filter = 0
EOF
sysctl --system >/dev/null

echo "[2/4] Writing K3s server configuration..."
mkdir -p /etc/rancher/k3s/config.yaml.d
cp "${SCRIPT_DIR}/config.yaml" /etc/rancher/k3s/config.yaml

if [[ -n "${NODE_IP:-}" || -n "${NODE_EXTERNAL_IP:-}" || -n "${TLS_SAN:-}" ]]; then
  {
    [[ -n "${NODE_IP:-}" ]] && echo "node-ip: \"${NODE_IP}\""
    [[ -n "${NODE_EXTERNAL_IP:-}" ]] && echo "node-external-ip: \"${NODE_EXTERNAL_IP}\""
    if [[ -n "${TLS_SAN:-}" ]]; then
      echo "tls-san:"
      for san in ${TLS_SAN//,/ }; do
        echo "  - \"${san}\""
      done
    fi
  } > /etc/rancher/k3s/config.yaml.d/10-host.yaml
fi

echo "[3/4] Installing K3s server (${K3S_VERSION})..."
curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION="${K3S_VERSION}" sh -s - server

echo "[4/4] Done."
echo "Node 1 will remain NotReady until Cilium CNI is installed via bootstrap-cluster.sh."
echo "Join token path: /var/lib/rancher/k3s/server/node-token"
