#!/usr/bin/env bash
# Detect which apps (frontend / backend / migrations) changed since the previous SemVer release tag.

set -euo pipefail

SEMVER_TAG_REGEX='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'

usage() {
  cat <<'EOF'
Usage: ./scripts/detect-changed-apps.sh [options]

Detect whether frontend, backend, and/or migrations need to be rebuilt based on git changes
since the previous SemVer tag (vMAJOR.MINOR.PATCH).

Options:
  --tag <vX.Y.Z>     Target release tag to evaluate (defaults to HEAD)
  --force            Skip change detection and mark all apps as changed
  --github-output    Append outputs (frontend, backend, migrations, prev_tag) to $GITHUB_OUTPUT
  -h, --help         Show this help message
EOF
}

TARGET_TAG=""
FORCE="false"
WRITE_GITHUB_OUTPUT="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tag)
      [[ $# -ge 2 ]] || { echo "Error: --tag requires a value." >&2; exit 1; }
      TARGET_TAG="$2"
      shift 2
      ;;
    --force)
      FORCE="true"
      shift
      ;;
    --github-output)
      WRITE_GITHUB_OUTPUT="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: unknown argument '$1'" >&2
      usage >&2
      exit 1
      ;;
  esac
done

TARGET_REF="HEAD"
if [[ -n "${TARGET_TAG}" ]]; then
  if [[ ! "${TARGET_TAG}" =~ ${SEMVER_TAG_REGEX} ]]; then
    echo "Error: tag '${TARGET_TAG}' is not a valid SemVer release tag (expected vMAJOR.MINOR.PATCH)." >&2
    exit 1
  fi
  if git rev-parse -q --verify "refs/tags/${TARGET_TAG}" >/dev/null 2>&1; then
    TARGET_REF="refs/tags/${TARGET_TAG}"
  fi
fi

semver_lt() {
  local a="${1#v}" b="${2#v}"
  local a1 a2 a3 b1 b2 b3
  IFS='.' read -r a1 a2 a3 <<< "${a}"
  IFS='.' read -r b1 b2 b3 <<< "${b}"
  if (( a1 != b1 )); then (( a1 < b1 )); return; fi
  if (( a2 != b2 )); then (( a2 < b2 )); return; fi
  (( a3 < b3 ))
}

emit_outputs() {
  local fe="$1" be="$2" mig="$3" prev="$4" reason="$5"
  echo "Detected changes (${reason}): frontend=${fe}, backend=${be}, migrations=${mig}, prev_tag=${prev:-none}" >&2
  echo "frontend=${fe}"
  echo "backend=${be}"
  echo "migrations=${mig}"
  echo "prev_tag=${prev}"
  if [[ "${WRITE_GITHUB_OUTPUT}" == "true" ]]; then
    if [[ -z "${GITHUB_OUTPUT:-}" ]]; then
      echo "Error: GITHUB_OUTPUT environment variable is not set." >&2
      exit 1
    fi
    {
      echo "frontend=${fe}"
      echo "backend=${be}"
      echo "migrations=${mig}"
      echo "prev_tag=${prev}"
    } >> "${GITHUB_OUTPUT}"
  fi
}

if [[ "${FORCE}" == "true" ]]; then
  emit_outputs "true" "true" "true" "" "forced (--force)"
  exit 0
fi

# Check for explicit [rebuild-all] override in tag annotation message
if [[ -n "${TARGET_TAG}" ]] && git rev-parse -q --verify "refs/tags/${TARGET_TAG}" >/dev/null 2>&1; then
  tag_body="$(git tag -l --format='%(contents)' "${TARGET_TAG}")"
  if [[ "${tag_body}" == *"[rebuild-all]"* ]]; then
    emit_outputs "true" "true" "true" "" "tag message contains [rebuild-all]"
    exit 0
  fi
fi

# Find the highest existing SemVer tag strictly lower than TARGET_TAG (or highest overall if no TARGET_TAG)
prev_tag=""
while IFS= read -r tag; do
  [[ -n "${tag}" ]] || continue
  if [[ -n "${TARGET_TAG}" ]]; then
    if semver_lt "${tag}" "${TARGET_TAG}"; then
      prev_tag="${tag}"
    fi
  else
    prev_tag="${tag}"
  fi
done < <(
  git tag --list 'v*' \
    | grep -E "${SEMVER_TAG_REGEX}" \
    | sed 's/^v//' \
    | sort -t. -k1,1n -k2,2n -k3,3n \
    | sed 's/^/v/' \
    || true
)

if [[ -z "${prev_tag}" ]]; then
  emit_outputs "true" "true" "true" "" "initial release (no previous SemVer tag)"
  exit 0
fi

frontend="false"
backend="false"
migrations="false"
lockfile_changed="false"
workspace_pkg_changed="false"

while IFS= read -r file; do
  [[ -n "${file}" ]] || continue

  case "${file}" in
    apps/frontend/*)
      frontend="true"
      if [[ "${file}" == "apps/frontend/package.json" ]]; then
        workspace_pkg_changed="true"
      fi
      ;;
    apps/backend/*)
      backend="true"
      if [[ "${file}" == "apps/backend/package.json" ]]; then
        workspace_pkg_changed="true"
      fi
      ;;
    apps/migrations/*)
      migrations="true"
      if [[ "${file}" == "apps/migrations/package.json" ]]; then
        workspace_pkg_changed="true"
      fi
      ;;
    packages/database/drizzle/migrations/*)
      migrations="true"
      ;;
    packages/database/*|packages/email-templates/*)
      backend="true"
      if [[ "${file}" == packages/*/package.json ]]; then
        workspace_pkg_changed="true"
      fi
      ;;
    packages/types/*|packages/utils/*)
      frontend="true"
      backend="true"
      if [[ "${file}" == packages/*/package.json ]]; then
        workspace_pkg_changed="true"
      fi
      ;;
    tsconfig.json|turbo.json|pnpm-workspace.yaml|.dockerignore)
      frontend="true"
      backend="true"
      migrations="true"
      ;;
    pnpm-lock.yaml)
      lockfile_changed="true"
      ;;
  esac
done < <(git diff --name-only "${prev_tag}..${TARGET_REF}")

# If only pnpm-lock.yaml changed (e.g. lockfile-only dependency bump), rebuild all apps
if [[ "${lockfile_changed}" == "true" && "${workspace_pkg_changed}" == "false" ]]; then
  frontend="true"
  backend="true"
  migrations="true"
fi

emit_outputs "${frontend}" "${backend}" "${migrations}" "${prev_tag}" "diff ${prev_tag}..${TARGET_TAG:-HEAD}"
