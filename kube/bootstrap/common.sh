#!/usr/bin/env bash
# Shared host preparation, UFW firewall, and idempotent K3s helpers
# Sourced by node1-apps/install.sh and node2-observability/install.sh

set -euo pipefail

K3S_VERSION="${K3S_VERSION:-v1.32.4+k3s1}"
CLUSTER_CIDR="${CLUSTER_CIDR:-10.42.0.0/16}"
SERVICE_CIDR="${SERVICE_CIDR:-10.43.0.0/16}"

ENABLE_UFW="${ENABLE_UFW:-true}"
SSH_PORT="${SSH_PORT:-22}"
K8S_API_ALLOWED_CIDRS="${K8S_API_ALLOWED_CIDRS:-0.0.0.0/0}"
PEER_NODE_IPS="${PEER_NODE_IPS:-}"
FORCE_K3S_INSTALL="${FORCE_K3S_INSTALL:-false}"

require_root() {
  if [[ "${EUID}" -ne 0 ]]; then
    echo "Error: run this script as root (sudo)." >&2
    exit 1
  fi
}

is_ip_or_cidr() {
  local value="$1"
  [[ "${value}" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}(/[0-9]{1,2})?$ ]] || \
    [[ "${value}" == *:* && "${value}" =~ ^[0-9a-fA-F:]+(/[0-9]{1,3})?$ ]]
}

extract_host_from_url() {
  local url="$1"
  local rest="${url#*://}"
  rest="${rest%%/*}"
  if [[ "${rest}" == \[*\]* ]]; then
    # IPv6 in brackets: [2001:db8::1]:6443
    rest="${rest#\[}"
    echo "${rest%%\]*}"
  else
    echo "${rest%%:*}"
  fi
}

install_base_packages() {
  if ! command -v apt-get >/dev/null 2>&1; then
    echo "Notice: apt-get not found; skipping automatic package installation."
    return 0
  fi

  local packages=(curl ca-certificates wireguard-tools open-iscsi jq)
  if [[ "${ENABLE_UFW}" == "true" ]]; then
    packages+=(ufw)
  fi

  local missing=()
  local pkg
  for pkg in "${packages[@]}"; do
    if ! dpkg -s "${pkg}" >/dev/null 2>&1; then
      missing+=("${pkg}")
    fi
  done

  if [[ "${#missing[@]}" -gt 0 ]]; then
    echo "Installing missing packages: ${missing[*]}..."
    DEBIAN_FRONTEND=noninteractive apt-get update -qq
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${missing[@]}"
  fi
}

configure_kernel_and_sysctl() {
  cat <<'EOF' > /etc/modules-load.d/k3s-cilium.conf
# Managed by kube/bootstrap/common.sh
wireguard
overlay
br_netfilter
EOF

  local mod
  for mod in wireguard overlay br_netfilter; do
    modprobe "${mod}" || true
  done

  cat <<'EOF' > /etc/sysctl.d/99-k3s-cilium.conf
# Managed by kube/bootstrap/common.sh
fs.inotify.max_user_instances = 1024
fs.inotify.max_user_watches = 524288
net.ipv4.ip_forward = 1
net.ipv4.conf.all.rp_filter = 0
net.ipv4.conf.default.rp_filter = 0
EOF

  sysctl --system >/dev/null
}

configure_ufw() {
  local role="$1" # server | agent

  if [[ "${ENABLE_UFW}" != "true" ]]; then
    echo "Skipping UFW setup (ENABLE_UFW=${ENABLE_UFW})."
    return 0
  fi

  if ! command -v ufw >/dev/null 2>&1; then
    echo "Warning: ufw is not installed; skipping firewall setup." >&2
    return 0
  fi

  if [[ -z "${PEER_NODE_IPS}" ]]; then
    echo "Error: PEER_NODE_IPS must be set when ENABLE_UFW=true (e.g. PEER_NODE_IPS='<peer-ip>'), or set ENABLE_UFW=false." >&2
    exit 1
  fi

  # Validate peer IPs before mutating firewall rules
  local peer_list=()
  local raw_peer
  IFS=',' read -r -a raw_peers <<< "${PEER_NODE_IPS}"
  for raw_peer in "${raw_peers[@]}"; do
    raw_peer="${raw_peer//[[:space:]]/}"
    [[ -z "${raw_peer}" ]] && continue
    if ! is_ip_or_cidr "${raw_peer}"; then
      echo "Error: PEER_NODE_IPS entry '${raw_peer}' is not a valid IP or CIDR." >&2
      exit 1
    fi
    peer_list+=("${raw_peer}")
  done

  if [[ "${#peer_list[@]}" -eq 0 ]]; then
    echo "Error: PEER_NODE_IPS contains no valid IP addresses." >&2
    exit 1
  fi

  # Always allow SSH before enabling UFW to avoid lockout
  ufw allow "${SSH_PORT}/tcp" comment 'SSH' >/dev/null

  if [[ "${role}" == "server" ]]; then
    ufw allow 80/tcp comment 'Traefik HTTP' >/dev/null
    ufw allow 443/tcp comment 'Traefik HTTPS' >/dev/null
    ufw allow 443/udp comment 'Traefik HTTP/3' >/dev/null

    local cidr
    IFS=',' read -r -a api_cidrs <<< "${K8S_API_ALLOWED_CIDRS}"
    for cidr in "${api_cidrs[@]}"; do
      cidr="${cidr//[[:space:]]/}"
      [[ -z "${cidr}" ]] && continue
      if [[ "${cidr}" == "0.0.0.0/0" || "${cidr}" == "any" ]]; then
        ufw allow 6443/tcp comment 'K3s API' >/dev/null
      else
        ufw allow from "${cidr}" to any port 6443 proto tcp comment 'K3s API' >/dev/null
      fi
    done
  fi

  # Allow inter-node K3s + Cilium (VXLAN, WireGuard, Hubble, health) + kubelet + node-exporter
  local peer
  for peer in "${peer_list[@]}"; do
    if [[ "${role}" == "server" ]]; then
      ufw allow from "${peer}" to any port 6443 proto tcp comment 'K3s API peer' >/dev/null
    fi
    ufw allow from "${peer}" to any port 10250 proto tcp comment 'Kubelet peer' >/dev/null
    ufw allow from "${peer}" to any port 8472 proto udp comment 'Cilium VXLAN' >/dev/null
    ufw allow from "${peer}" to any port 51871 proto udp comment 'Cilium WireGuard' >/dev/null
    ufw allow from "${peer}" to any port 4240 proto tcp comment 'Cilium health' >/dev/null
    ufw allow from "${peer}" to any port 4244 proto tcp comment 'Hubble server' >/dev/null
    ufw allow from "${peer}" to any port 9100 proto tcp comment 'Node exporter' >/dev/null
  done

  # Allow pod & service CIDRs and Cilium virtual interfaces
  local net
  for net in "${CLUSTER_CIDR}" "${SERVICE_CIDR}"; do
    ufw allow from "${net}" comment 'K3s cluster CIDR' >/dev/null
    ufw route allow from "${net}" comment 'K3s cluster CIDR routed' >/dev/null
  done

  local iface
  for iface in cilium_host cilium_wg0 cilium_vxlan; do
    ufw allow in on "${iface}" comment "Cilium ${iface}" >/dev/null
  done

  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw --force enable >/dev/null
}

write_k3s_configs() {
  local base_config="$1"
  local include_tls_san="${2:-false}"

  K3S_CONFIG_CHANGED=false
  mkdir -p /etc/rancher/k3s/config.yaml.d

  if [[ ! -f /etc/rancher/k3s/config.yaml ]] || ! cmp -s "${base_config}" /etc/rancher/k3s/config.yaml; then
    install -m 0644 -o root -g root "${base_config}" /etc/rancher/k3s/config.yaml
    K3S_CONFIG_CHANGED=true
  fi

  local host_override="/etc/rancher/k3s/config.yaml.d/10-host.yaml"
  local has_host_vars=false
  if [[ -n "${NODE_IP:-}" || -n "${NODE_EXTERNAL_IP:-}" ]]; then
    has_host_vars=true
  fi
  if [[ "${include_tls_san}" == "true" && -n "${TLS_SAN:-}" ]]; then
    has_host_vars=true
  fi

  if [[ "${has_host_vars}" == "true" ]]; then
    local tmp_host
    tmp_host="$(mktemp)"
    {
      [[ -n "${NODE_IP:-}" ]] && echo "node-ip: \"${NODE_IP}\""
      [[ -n "${NODE_EXTERNAL_IP:-}" ]] && echo "node-external-ip: \"${NODE_EXTERNAL_IP}\""
      if [[ "${include_tls_san}" == "true" && -n "${TLS_SAN:-}" ]]; then
        echo "tls-san:"
        local san
        IFS=',' read -r -a sans <<< "${TLS_SAN}"
        for san in "${sans[@]}"; do
          san="${san//[[:space:]]/}"
          [[ -n "${san}" ]] && echo "  - \"${san}\""
        done
      fi
    } > "${tmp_host}"

    if [[ ! -f "${host_override}" ]] || ! cmp -s "${tmp_host}" "${host_override}"; then
      install -m 0644 -o root -g root "${tmp_host}" "${host_override}"
      K3S_CONFIG_CHANGED=true
    fi
    rm -f "${tmp_host}"
  elif [[ -f "${host_override}" ]]; then
    rm -f "${host_override}"
    K3S_CONFIG_CHANGED=true
  fi
}

get_installed_k3s_version() {
  if [[ -x /usr/local/bin/k3s ]]; then
    /usr/local/bin/k3s --version 2>/dev/null | awk 'NR==1 { print $3 }'
  fi
}

k3s_install_needed() {
  local service_name="$1" # k3s | k3s-agent

  if [[ "${FORCE_K3S_INSTALL}" == "true" ]]; then
    return 0
  fi

  if [[ ! -f "/etc/systemd/system/${service_name}.service" ]]; then
    return 0
  fi

  local installed_version
  installed_version="$(get_installed_k3s_version)"
  [[ "${installed_version}" != "${K3S_VERSION}" ]]
}
