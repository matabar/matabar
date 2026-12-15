#!/usr/bin/env bash
# Run `terragrunt run --all` for CI and do the two things Terragrunt cannot:
# set the `changes` and `destroys` outputs and render the log as Markdown for
# the PR comment (the drift issue body is rendered from plan.txt by
# render-drift-issue.sh, the blocked deploy issue by deploy-blocked-issue.sh).
#
# Everything else is Terragrunt's own configuration, passed by the workflow as
# environment variables: TG_FILTER (unit selection), TG_NON_INTERACTIVE,
# TG_NO_COLOR, TF_INPUT, TF_CLI_ARGS_plan. The one variable set here is
# PROVIDER_MIRROR_DIR: the Git filter runs units in a temporary worktree of
# HEAD, which has no copy of the gitignored mirror that infra:provider-mirror
# filled in this checkout (#462).
#
# Why a log grep for `changes`: the run report has per-unit results but no
# "plan has changes" field, and -detailed-exitcode cannot be used because the
# aggregate exit code is 2 even when another unit failed with 1, which would
# hide the failure. Without it the exit code means failure only.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

mode="${MODE:?plan or apply}"
repo_root="$(git rev-parse --show-toplevel)"
readonly mode repo_root
readonly out="${repo_root}/.github/ci-out"
readonly log="${out}/plan.txt"

# GitHub rejects comment bodies over 65536 characters: cut the log at 60000
# bytes. Runs on every exit so a failed run is reported too.
# Globals: mode, log, out, GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID
# Outputs: writes plan.md next to the log
render_markdown() {
  {
    printf '## Terragrunt %s\n\nRun: %s/%s/actions/runs/%s\n\n```\n' \
      "${mode}" "${GITHUB_SERVER_URL:-}" "${GITHUB_REPOSITORY:-}" "${GITHUB_RUN_ID:-}"
    head -c 60000 "${log}"
    printf '\n```\n'
  } > "${out}/plan.md"
}

# Run Terragrunt for MODE, tee its log, and set the `changes` and `destroys`
# outputs.
# Globals: mode, repo_root, log, out, TG_FILTER, GITHUB_OUTPUT; exports
#   PROVIDER_MIRROR_DIR
# Outputs: the Terragrunt log on stdout; changes=<bool> and destroys=<bool> to
#   GITHUB_OUTPUT
main() {
  local changes destroys
  export PROVIDER_MIRROR_DIR="${repo_root}/infra/.provider-mirror"
  mkdir -p "${out}"
  : > "${log}"
  trap render_markdown EXIT

  cd "${repo_root}/infra"
  echo "Terragrunt filter: ${TG_FILTER:-<all units>}" | tee -a "${log}"

  terragrunt run --all -- "${mode}" 2>&1 | tee -a "${log}"

  # Not reached when terragrunt fails: pipefail and set -e exit with its code.
  # A failed `check` assertion (project-checks) is drift too: it is only a
  # warning, so the plan itself would report no changes. (A check whose request
  # fails cannot pass silently: that data source is top-level, so the plan fails.)
  # render-drift-issue.sh reads the drifting units with the same pattern: change
  # both together.
  changes=false
  if [[ "${mode}" == plan ]] && grep -Eq 'Plan: .*\b[1-9][0-9]* to (import|add|change|destroy)|Check block assertion failed' "${log}"; then
    changes=true
  fi
  # A replacement counts in "to destroy" too (it adds and destroys), so this
  # one pattern covers both. Deploy applies nothing when it is true, unless a
  # manual run sets allow_destroy (deploy.yml). deploy-blocked-issue.sh reads
  # the units with the same pattern: change both together.
  destroys=false
  if [[ "${mode}" == plan ]] && grep -Eq 'Plan: .*\b[1-9][0-9]* to destroy' "${log}"; then
    destroys=true
  fi
  {
    echo "changes=${changes}"
    echo "destroys=${destroys}"
  } >> "${GITHUB_OUTPUT:-/dev/null}"
}

main "$@"
