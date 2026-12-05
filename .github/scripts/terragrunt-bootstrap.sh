#!/usr/bin/env bash
# Plan or apply the bootstrap-tier units in apply order, for the owner
# (`nx run infra:bootstrap-plan` / `infra:bootstrap-apply`, from infra/). They
# keep local state that exists only on the owner's machine, and CI never runs
# them, so this refuses CI like infra:tg. Extra arguments go to every unit's
# command (for example -refresh-only). Stops at the first unit that fails.
set -euo pipefail

if [[ -n "${CI:-}" ]] && [[ "${CI}" != false ]]; then
  echo "infra:bootstrap-* is for local use. The bootstrap units never run in CI." >&2
  exit 1
fi

mode="${1:?plan or apply}"
readonly mode
shift
case "${mode}" in
  plan | apply) ;;
  *)
    echo "mode must be plan or apply, got: ${mode}" >&2
    exit 1
    ;;
esac

# Apply order (AGENTS.md, "Apply Order"): project, state buckets, Workload
# Identity. The retiring europe-west3 bucket unit is left out on purpose: it is
# applied and destroyed once by hand (#253), and an apply here after that would
# recreate the bucket.
units=(
  live/prod/gcp/europe-west4/projects/matabar-prod/project
  live/prod/gcp/europe-west4/bootstrap/tfstate
  live/prod/gcp/europe-west4/bootstrap/github-wif
)

for unit in "${units[@]}"; do
  echo "==> terragrunt ${mode} ${unit}"
  terragrunt --working-dir "${unit}" "${mode}" "$@"
done
