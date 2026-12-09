#!/usr/bin/env bash
# Run Terragrunt by hand for the owner
# (`bun --bun nx run infra:tg -- <arguments>`, run from the repository root;
# `--working-dir` is relative to infra/). CI uses infra:plan and infra:apply,
# never this, so it refuses there.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

if [[ -n "${CI:-}" ]] && [[ "${CI}" != false ]]; then
  echo "infra:tg is for local use. CI runs infra:plan and infra:apply." >&2
  exit 1
fi

exec terragrunt "$@"
