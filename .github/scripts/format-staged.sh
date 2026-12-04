#!/usr/bin/env bash
# Pre-commit formatter (called by lefthook.yml with the staged infra/**/*.tf and
# *.hcl files as arguments): format them through the Nx target infra:fmt-fix.
# A path with characters outside [A-Za-z0-9._/-] is skipped with a warning and
# never reaches the Nx command (the target puts the list in a shell command,
# see fmt-fix.sh and AGENTS.md, "Things agents get wrong"). lefthook re-stages
# the formatted files (stage_fixed).
set -euo pipefail

files=""
for f in "$@"; do
  case "${f}" in
    *[!A-Za-z0-9._/-]*) echo "pre-commit: skipping ${f} (characters outside [A-Za-z0-9._/-])" >&2 ;;
    *) files="${files:+${files},}${f}" ;;
  esac
done
[[ -n "${files}" ]] || exit 0
exec bun --bun nx run infra:fmt-fix --files="${files}"
