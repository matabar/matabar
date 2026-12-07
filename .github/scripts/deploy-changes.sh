#!/usr/bin/env bash
# Decide which parts of the Deploy workflow run: write `home=true` to
# $GITHUB_OUTPUT when a path the site's image or deploy depends on changed
# between BASE and HEAD, else `home=false`, and `infra=true` when anything under
# infra/ changed, else `infra=false`. An empty BASE (a manual run, or no
# successful Deploy among the latest commits) means every path changed. The
# `base` job of deploy.yml runs it, without cloud credentials and without Nx; it
# needs only bash and git, with full history checked out. An unknown BASE fails
# the job instead of skipping the plan or the deploy.
#
# `infra` only gates whether Deploy plans at all: which units it plans stays
# Terragrunt's Git filter. Every file a unit reads is under infra/ (root.hcl,
# env.hcl, provider.hcl, the modules), so with `infra=false` the filter would
# select no unit.
#
# Env: BASE   commit of the last successful Deploy run, or empty
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

# The paths that used to start `Deploy home` on a push (docs/apps/home.md,
# "Deploy"); `docs/` is served by the app at /docs.
readonly HOME_PATHS=(
  apps/home
  ':(exclude)apps/home/README.md'
  docs
  package.json
  bun.lock
  tsconfig.common.json
  .dockerignore
  .github/workflows/deploy.yml
  .github/workflows/deploy-home.yml
)

# Everything the Terragrunt units read (docs/infrastructure/plan-deploy-drift.md,
# "Unit selection").
readonly INFRA_PATHS=(
  infra
  ':(exclude)infra/README.md'
)

#######################################
# Decide whether one part changed since BASE, write it and log it.
# Globals:   GITHUB_OUTPUT
# Arguments: the output name, the base revision (may be empty), the paths
# Outputs:   `<name>=<true|false>` to $GITHUB_OUTPUT (stdout without it), the
#            changed paths and the decision to stdout
#######################################
decide() {
  local name="$1"
  local base="$2"
  shift 2
  local value=true
  local changed
  if [[ -n "${base}" ]]; then
    changed="$(git diff --name-only "${base}" HEAD -- "$@")"
    if [[ -z "${changed}" ]]; then
      value=false
    else
      printf '%s changed since %s:\n%s\n' "${name}" "${base}" "${changed}"
    fi
  else
    echo "No base revision: every ${name} path counts as changed."
  fi
  echo "${name}=${value}" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "Deploy ${name}: ${value}"
}

#######################################
# Check BASE, then decide for the site and the infrastructure.
# Globals:   BASE, HOME_PATHS, INFRA_PATHS
# Arguments: none
# Outputs:   see decide
#######################################
main() {
  local base="${BASE:-}"
  if [[ -n "${base}" ]] \
    && ! git rev-parse --verify --quiet "${base}^{commit}" > /dev/null; then
    echo "Unknown base revision: ${base}" >&2
    return 1
  fi
  decide home "${base}" "${HOME_PATHS[@]}"
  decide infra "${base}" "${INFRA_PATHS[@]}"
}

main "$@"
