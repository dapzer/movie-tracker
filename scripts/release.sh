#!/usr/bin/env bash
# Create and push a SemVer git tag (vMAJOR.MINOR.PATCH) to trigger CI/CD release builds.

set -euo pipefail

SEMVER_REGEX='^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
TAG_REGEX='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
DEFAULT_BRANCH="master"

usage() {
  cat <<'EOF'
Usage: ./scripts/release.sh <patch|minor|major|X.Y.Z|vX.Y.Z> [options]

Create an annotated SemVer git tag and push it to origin to trigger CI/CD.

Arguments:
  patch           Bump patch version (vX.Y.Z -> vX.Y.(Z+1))
  minor           Bump minor version (vX.Y.Z -> vX.(Y+1).0)
  major           Bump major version (vX.Y.Z -> v(X+1).0.0)
  X.Y.Z | vX.Y.Z  Explicit SemVer version (normalized to vX.Y.Z)

Options:
  --dry-run       Print the next version without creating or pushing a tag
  --no-push       Create the git tag locally without pushing to origin
  --allow-dirty   Allow tagging with uncommitted changes
  --allow-branch  Allow tagging from a branch other than master (or unpushed commits)
  -m, --message   Custom annotated tag message (default: "Release <tag>")
  -h, --help      Show this help message

Examples:
  ./scripts/release.sh patch
  ./scripts/release.sh minor --dry-run
  ./scripts/release.sh major
  ./scripts/release.sh v1.0.0
EOF
}

die() {
  echo "Error: $*" >&2
  exit 1
}

BUMP=""
DRY_RUN="false"
NO_PUSH="false"
ALLOW_DIRTY="false"
ALLOW_BRANCH="false"
TAG_MESSAGE=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    --dry-run)
      DRY_RUN="true"
      shift
      ;;
    --no-push)
      NO_PUSH="true"
      shift
      ;;
    --allow-dirty)
      ALLOW_DIRTY="true"
      shift
      ;;
    --allow-branch)
      ALLOW_BRANCH="true"
      shift
      ;;
    -m|--message)
      [[ $# -ge 2 ]] || die "Option $1 requires a value."
      TAG_MESSAGE="$2"
      shift 2
      ;;
    -*)
      die "Unknown option: $1 (run with --help for usage)"
      ;;
    *)
      if [[ -n "${BUMP}" ]]; then
        die "Unexpected extra argument: $1"
      fi
      BUMP="$1"
      shift
      ;;
  esac
done

if [[ -z "${BUMP}" ]]; then
  usage >&2
  exit 1
fi

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Not inside a git repository."

current_branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "${ALLOW_BRANCH}" != "true" && "${current_branch}" != "${DEFAULT_BRANCH}" ]]; then
  die "Releases must be created from '${DEFAULT_BRANCH}' (current branch: '${current_branch}'). Pass --allow-branch to override."
fi

if [[ "${ALLOW_DIRTY}" != "true" ]]; then
  if [[ -n "$(git status --porcelain)" ]]; then
    die "Working tree has uncommitted changes. Commit/stash them first or pass --allow-dirty."
  fi
fi

has_origin="false"
if git remote get-url origin >/dev/null 2>&1; then
  has_origin="true"
fi

if [[ "${has_origin}" == "true" ]]; then
  if [[ "${DRY_RUN}" == "true" || "${NO_PUSH}" == "true" ]]; then
    if ! git fetch origin --tags --quiet 2>/dev/null; then
      echo "Warning: could not fetch tags from origin; using local tags." >&2
    fi
  else
    git fetch origin --tags --quiet || die "Failed to fetch tags from origin."
  fi
fi

if [[ "${ALLOW_BRANCH}" != "true" && "${has_origin}" == "true" ]] && git rev-parse -q --verify "refs/remotes/origin/${DEFAULT_BRANCH}" >/dev/null 2>&1; then
  if ! git merge-base --is-ancestor HEAD "origin/${DEFAULT_BRANCH}"; then
    if [[ "${DRY_RUN}" == "true" ]]; then
      echo "Warning: HEAD has commits not yet pushed to origin/${DEFAULT_BRANCH}. Run 'git push origin ${DEFAULT_BRANCH}' before releasing." >&2
    elif [[ "${NO_PUSH}" != "true" ]]; then
      die "HEAD has commits not yet pushed to origin/${DEFAULT_BRANCH}. Run 'git push origin ${DEFAULT_BRANCH}' first (or pass --allow-branch)."
    fi
  fi
fi

latest_tag="$(
  git tag --list 'v*' \
    | grep -E "${TAG_REGEX}" \
    | sed 's/^v//' \
    | sort -t. -k1,1n -k2,2n -k3,3n \
    | tail -n 1 \
    | sed 's/^/v/' \
    || true
)"

if [[ -z "${latest_tag}" || "${latest_tag}" == "v" ]]; then
  latest_tag=""
  major=0
  minor=0
  patch=0
else
  version_no_v="${latest_tag#v}"
  IFS='.' read -r major minor patch <<< "${version_no_v}"
fi

case "${BUMP}" in
  patch)
    next_tag="v${major}.${minor}.$((patch + 1))"
    ;;
  minor)
    next_tag="v${major}.$((minor + 1)).0"
    ;;
  major)
    next_tag="v$((major + 1)).0.0"
    ;;
  *)
    if [[ "${BUMP}" =~ ${SEMVER_REGEX} ]]; then
      next_tag="v${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.${BASH_REMATCH[3]}"
    else
      die "Invalid version/bump '${BUMP}'. Expected: patch, minor, major, or SemVer (e.g. 1.2.3 or v1.2.3)."
    fi
    ;;
esac

if git rev-parse -q --verify "refs/tags/${next_tag}" >/dev/null 2>&1; then
  die "Tag '${next_tag}' already exists."
fi

if [[ -z "${TAG_MESSAGE}" ]]; then
  TAG_MESSAGE="Release ${next_tag}"
fi

commit_sha="$(git rev-parse --short HEAD)"
commit_subject="$(git log -1 --pretty=%s)"

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
apps_summary=""
if [[ -x "${script_dir}/detect-changed-apps.sh" ]]; then
  detect_args=()
  if [[ "${TAG_MESSAGE}" == *"[rebuild-all]"* ]]; then
    detect_args+=(--force)
  fi
  fe_changed="false"
  be_changed="false"
  mig_changed="false"
  while IFS='=' read -r k v; do
    case "${k}" in
      frontend) fe_changed="${v}" ;;
      backend) be_changed="${v}" ;;
      migrations) mig_changed="${v}" ;;
    esac
  done < <("${script_dir}/detect-changed-apps.sh" "${detect_args[@]}" 2>/dev/null || true)

  rebuilt_apps=()
  skipped_apps=()
  [[ "${fe_changed}" == "true" ]] && rebuilt_apps+=(frontend) || skipped_apps+=(frontend)
  [[ "${be_changed}" == "true" ]] && rebuilt_apps+=(backend) || skipped_apps+=(backend)
  [[ "${mig_changed}" == "true" ]] && rebuilt_apps+=(migrations) || skipped_apps+=(migrations)

  if [[ ${#rebuilt_apps[@]} -eq 0 ]]; then
    apps_summary="none (no app changes since ${latest_tag})"
  else
    rebuilt_label="$(printf '%s, ' "${rebuilt_apps[@]}")"
    rebuilt_label="${rebuilt_label%, }"
    if [[ ${#skipped_apps[@]} -gt 0 ]]; then
      skipped_label="$(printf '%s, ' "${skipped_apps[@]}")"
      skipped_label="${skipped_label%, }"
      apps_summary="${rebuilt_label} (${skipped_label} skipped)"
    else
      apps_summary="${rebuilt_label}"
    fi
  fi
fi

echo "Current version : ${latest_tag:-none (starting from v0.0.0)}"
echo "Next version    : ${next_tag}"
echo "Commit          : ${commit_sha} (${commit_subject})"
echo "Tag message     : ${TAG_MESSAGE}"
if [[ -n "${apps_summary}" ]]; then
  echo "Apps to rebuild : ${apps_summary}"
fi

if [[ "${DRY_RUN}" == "true" ]]; then
  echo ""
  echo "[dry-run] Would run:"
  echo "  git tag -a ${next_tag} -m \"${TAG_MESSAGE}\""
  if [[ "${NO_PUSH}" != "true" ]]; then
    echo "  git push origin refs/tags/${next_tag}"
  fi
  exit 0
fi

git tag -a "${next_tag}" -m "${TAG_MESSAGE}"
echo "Created tag ${next_tag}."

if [[ "${NO_PUSH}" == "true" ]]; then
  echo "Skipped push (--no-push). Push manually with: git push origin refs/tags/${next_tag}"
  exit 0
fi

[[ "${has_origin}" == "true" ]] || die "Git remote 'origin' is not configured."

git push origin "refs/tags/${next_tag}"
echo "Pushed ${next_tag} to origin. CI/CD build and Kubernetes manifest update triggered."
