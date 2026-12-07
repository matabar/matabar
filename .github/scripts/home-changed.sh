#!/usr/bin/env bash
# Decide whether the Deploy workflow deploys the home app: write
# `home=true` to $GITHUB_OUTPUT when a path the site's image or deploy depends
# on changed between BASE and HEAD, else `home=false`. An empty BASE (a manual
# run, or no successful Deploy among the latest commits) means every path
# changed. The `base` job of deploy.yml runs it, without cloud credentials and
# without Nx; it needs only bash and git, with full history checked out. An
# unknown BASE fails the job instead of skipping the deploy.
#
# Env: BASE   commit of the last successful Deploy run, or empty
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

# The paths that used to start `Deploy home` on a push (docs/apps/home.md,
# "Deploy"); `docs/` is served by the app at /docs.
readonly PATHS=(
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

#######################################
# Write the decision and log it.
# Globals:   BASE, PATHS, GITHUB_OUTPUT
# Arguments: none
# Outputs:   `home=<true|false>` to $GITHUB_OUTPUT (stdout without it), the
#            changed paths and the decision to stdout
#######################################
main() {
  local base="${BASE:-}"
  local home=true
  local changed
  if [[ -n "${base}" ]]; then
    if ! git rev-parse --verify --quiet "${base}^{commit}" > /dev/null; then
      echo "Unknown base revision: ${base}" >&2
      return 1
    fi
    changed="$(git diff --name-only "${base}" HEAD -- "${PATHS[@]}")"
    if [[ -z "${changed}" ]]; then
      home=false
    else
      printf 'Changed since %s:\n%s\n' "${base}" "${changed}"
    fi
  else
    echo "No base revision: every path counts as changed."
  fi
  echo "home=${home}" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "Deploy home: ${home}"
}

main "$@"
