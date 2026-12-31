#!/usr/bin/env bash
# Update frontend.image.tag, backend.image.tag, and/or migrations.image.tag in the production Kubernetes values file.

set -euo pipefail

SEMVER_TAG_REGEX='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
VALUES_FILE="kube/environments/prod/movie-tracker-values.yaml"

usage() {
  echo "Usage: $0 <vX.Y.Z> [--frontend] [--backend] [--migrations] [values-file]" >&2
  echo "  If none of --frontend, --backend, --migrations is passed, all three are updated." >&2
}

NEW_TAG=""
TARGETS=()
POSITIONAL=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --frontend)
      TARGETS+=("frontend")
      shift
      ;;
    --backend)
      TARGETS+=("backend")
      shift
      ;;
    --migrations)
      TARGETS+=("migrations")
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Error: unknown option '$1'" >&2
      usage
      exit 1
      ;;
    *)
      POSITIONAL+=("$1")
      shift
      ;;
  esac
done

if [[ ${#POSITIONAL[@]} -lt 1 || ${#POSITIONAL[@]} -gt 2 ]]; then
  usage
  exit 1
fi

NEW_TAG="${POSITIONAL[0]}"
if [[ ${#POSITIONAL[@]} -eq 2 ]]; then
  VALUES_FILE="${POSITIONAL[1]}"
fi

if [[ ${#TARGETS[@]} -eq 0 ]]; then
  TARGETS=("frontend" "backend" "migrations")
fi

if [[ ! "${NEW_TAG}" =~ ${SEMVER_TAG_REGEX} ]]; then
  echo "Error: tag '${NEW_TAG}' is not a valid SemVer release tag (expected vMAJOR.MINOR.PATCH)." >&2
  exit 1
fi

if [[ ! -f "${VALUES_FILE}" ]]; then
  echo "Error: values file not found: ${VALUES_FILE}" >&2
  exit 1
fi

python3 - "${VALUES_FILE}" "${NEW_TAG}" "${TARGETS[@]}" <<'PY'
import re
import sys
from pathlib import Path

values_path = Path(sys.argv[1])
new_tag = sys.argv[2]
target_sections = set(sys.argv[3:])

lines = values_path.read_text(encoding="utf-8").splitlines(keepends=True)

updated = set()

top_key = None
sub_key = None
out_lines = []

top_re = re.compile(r"^([A-Za-z0-9_-]+):\s*(?:#.*)?$")
sub_re = re.compile(r"^  ([A-Za-z0-9_-]+):\s*(?:#.*)?$")
tag_re = re.compile(r"^(\s*tag:\s*)(.+?)(\s*(?:#.*)?)$")

for line in lines:
    stripped = line.rstrip("\r\n")
    eol = line[len(stripped):]

    if not stripped.strip() or stripped.lstrip().startswith("#"):
        out_lines.append(line)
        continue

    indent = len(stripped) - len(stripped.lstrip(" "))

    if indent == 0:
        m = top_re.match(stripped)
        top_key = m.group(1) if m else None
        sub_key = None
        out_lines.append(line)
        continue

    if indent == 2:
        m = sub_re.match(stripped)
        sub_key = m.group(1) if m else None
        out_lines.append(line)
        continue

    if indent == 4 and top_key in target_sections and sub_key == "image":
        m = tag_re.match(stripped)
        if m:
            out_lines.append(f'{m.group(1)}"{new_tag}"{m.group(3)}{eol}')
            updated.add(top_key)
            continue

    out_lines.append(line)

missing = target_sections - updated
if missing:
    sys.stderr.write(
        f"Error: failed to locate image.tag for section(s): {', '.join(sorted(missing))} in {values_path}\n"
    )
    sys.exit(1)

values_path.write_text("".join(out_lines), encoding="utf-8")
PY

echo "Updated image.tag for (${TARGETS[*]}) to '${NEW_TAG}' in ${VALUES_FILE}."
