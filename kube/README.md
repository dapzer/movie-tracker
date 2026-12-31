# Movie Tracker Kubernetes (2-Node K3s + Cilium + Argo CD + Helm)

## Cluster Topology

- **Node 1 (`workload=apps`)**: `k3s server` (control-plane + core apps & Postgres databases: Traefik, cert-manager, Harbor, Argo CD, Movie Tracker frontend/backend/dbx/postgres, Umami Postgres, Uptrace Postgres).
- **Node 2 (`workload=observability`, taint `workload=observability:NoSchedule`)**: `k3s agent` (Movie Tracker Valkey, Umami app, Uptrace app/ClickHouse/Valkey, VictoriaMetrics stack + Grafana, VictoriaLogs, OTel Collector, exporters).
- **DaemonSets on BOTH nodes** (with `tolerations: [{ operator: Exists }]`): Cilium CNI (WireGuard encryption + kube-proxy replacement), `prometheus-node-exporter`, `victoria-logs-collector`.

## Directory Layout

- `kube/bootstrap/` — shared host/UFW helpers (`common.sh`), K3s server/agent configs and install scripts, `local-path-retain` StorageClass, cluster bootstrap script.
- `kube/charts/` — Reusable base Helm charts (`app`, `postgres`, `valkey`) with `values.schema.json` and hardened non-root defaults.
- `kube/apps/` — Umbrella Helm charts (`movie-tracker`, `umami`, `uptrace`) composing base subcharts plus app-specific manifests.
- `kube/infrastructure/` — Pinned upstream Helm values for Cilium, Traefik, cert-manager, Harbor, and Argo CD (with KSOPS).
- `kube/observability/` — Pinned upstream Helm values for VictoriaMetrics, Grafana, VictoriaLogs, `victoria-logs-collector`, OTel Collector, DB/Valkey exporters, and Grafana dashboards.
- `kube/argocd/` — Argo CD App-of-Apps manifests with ordered sync waves.
- `kube/environments/prod/` — Production overrides and SOPS + age + KSOPS encrypted secrets.

## 1. Prepare SOPS + age Secrets

Each application/secret has its own template (`kube/environments/prod/secrets/<name>.example.yaml`) and encrypted file (`<name>.enc.yaml`):
- `movie-tracker` (`movie-tracker-secrets`)
- `harbor-pull-secret` (`harbor-pull-secret`)
- `umami` (`umami-secrets`)
- `uptrace` (`uptrace-secrets`)
- `observability` (`observability-secrets`)
- `harbor` (`harbor-secrets`)
- `cert-manager` (`cert-manager-secrets`)

```bash
# Generate an age keypair (store keys.txt securely outside Git)
mkdir -p ~/.config/sops/age
age-keygen -o ~/.config/sops/age/keys.txt

# Put the public age1... key into kube/environments/prod/.sops.yaml
# For each secret file, copy <name>.example.yaml to a temporary plaintext file,
# fill in production values, encrypt to <name>.enc.yaml, and remove the plaintext copy:
for name in movie-tracker harbor-pull-secret umami uptrace observability harbor cert-manager; do
  cp "kube/environments/prod/secrets/${name}.example.yaml" "/tmp/${name}.plain.yaml"
  ${EDITOR:-vi} "/tmp/${name}.plain.yaml"
  sops --config kube/environments/prod/.sops.yaml \
    --filename-override "kube/environments/prod/secrets/${name}.enc.yaml" \
    --encrypt "/tmp/${name}.plain.yaml" > "kube/environments/prod/secrets/${name}.enc.yaml"
  rm -f "/tmp/${name}.plain.yaml"
done

# Edit an individual encrypted secret in place later:
SOPS_AGE_KEY_FILE="$HOME/.config/sops/age/keys.txt" \
  sops --config kube/environments/prod/.sops.yaml \
  kube/environments/prod/secrets/movie-tracker.enc.yaml
```

Also update `k8sServiceHost` in `kube/infrastructure/cilium/values.yaml` to Node 1's IP/DNS before pushing to `master`.

## 2. Local Helm Validation

```bash
for app in movie-tracker umami uptrace; do
  helm dependency update "kube/apps/${app}"
  helm lint --strict "kube/apps/${app}" -f "kube/environments/prod/${app}-values.yaml"
  helm template "${app}" "kube/apps/${app}" -f "kube/environments/prod/${app}-values.yaml" > /dev/null
done
```

## 3. Bootstrap the 2-Node K3s Cluster

Both node install scripts install required OS packages, persist `wireguard`/`overlay`/`br_netfilter` modules and `sysctl` settings, configure UFW (can be disabled with `ENABLE_UFW=false` if using a cloud firewall), and install/update K3s idempotently.

On **Node 1** (replace `K8S_API_ALLOWED_CIDRS` with your admin IP/VPN CIDR to restrict port `6443/tcp`, and set `SSH_PORT` if non-default):
```bash
sudo NODE_IP="<node1-ip>" \
  NODE_EXTERNAL_IP="<node1-public-ip>" \
  TLS_SAN="<node1-public-ip>" \
  PEER_NODE_IPS="<node2-ip>" \
  ./kube/bootstrap/node1-apps/install.sh
sudo cat /var/lib/rancher/k3s/server/node-token
```

On **Node 2** (`PEER_NODE_IPS` is auto-derived from `K3S_URL` when it contains an IP; pass `PEER_NODE_IPS="<node1-ip>"` explicitly if `K3S_URL` uses a hostname):
```bash
sudo K3S_URL="https://<node1-ip>:6443" \
  K3S_TOKEN="<token>" \
  NODE_IP="<node2-ip>" \
  ./kube/bootstrap/node2-observability/install.sh
```

From your workstation (with `KUBECONFIG` pointing to Node 1):
```bash
K8S_API_HOST="<node1-ip>" \
SOPS_AGE_KEY_FILE="$HOME/.config/sops/age/keys.txt" \
  ./kube/bootstrap/bootstrap-cluster.sh
```

## 4. Safe Data Migration from Docker Swarm

1. Lower DNS TTL to 60s ahead of cutover.
2. Push built `frontend`, `backend`, and `migrations` images to Harbor (`registry.movie-tracker.app/movie-tracker/*`) and update the pinned release tags in `kube/environments/prod/movie-tracker-values.yaml`.
3. During a brief maintenance window, scale Swarm `backend` to `0` (`docker service scale movie-tracker_backend=0`) so no writes occur.
4. Export PostgreSQL dumps from Swarm:
   ```bash
   docker exec "$(docker ps -qf name=movie-tracker_postgres)" \
     pg_dump -U spaceman -d movietracker -Fc > movietracker.dump
   docker exec "$(docker ps -qf name=umami_db)" \
     pg_dump -U umami -d umami -Fc > umami.dump
   ```
5. Restore into K3s PostgreSQL StatefulSets:
   ```bash
   kubectl cp movietracker.dump movie-tracker/postgres-0:/tmp/movietracker.dump
   kubectl exec -n movie-tracker postgres-0 -- \
     pg_restore -U spaceman -d movietracker --clean --if-exists --no-owner /tmp/movietracker.dump

   kubectl cp umami.dump umami/umami-db-0:/tmp/umami.dump
   kubectl exec -n umami umami-db-0 -- \
     pg_restore -U umami -d umami --clean --if-exists --no-owner /tmp/umami.dump
   ```
6. Sync `movie-tracker` and `umami` in Argo CD (the sync-wave 1 `migrations` Job runs Drizzle migrations idempotently before `backend`), verify via `curl --resolve movie-tracker.app:443:<node1-ip> https://movie-tracker.app`, then switch DNS to Node 1.
7. Keep Swarm volumes stopped (not deleted) for 48-72h as a rollback safety net.
