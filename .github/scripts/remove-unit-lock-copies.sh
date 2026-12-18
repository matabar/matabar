#!/usr/bin/env bash
# Delete the gitignored `.terraform.lock.hcl` copies that Terragrunt left in
# unit directories under infra/live/ before root.hcl turned that copy off
# (`copy_terraform_lock_file = false`, #489). The committed lock of each module
# under infra/modules/ is the only lock, but Terragrunt copies a unit's copy
# over it in the cache on every run, so a copy left by an older run pins the
# old provider versions and `init` fails after a bump. The lock inside
# `.terragrunt-cache` is left alone: Terragrunt replaces it with the module's
# whenever the module changes, as every bump does. Tracked files are never
# touched. Takes no arguments. Run by `infra:remove-unit-locks`, which
# `infra:validate`, `infra:tg` and `infra:bootstrap-*` depend on.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

repo_root="$(git rev-parse --show-toplevel)"
readonly repo_root
readonly live_dir="${repo_root}/infra/live"

# Remove every untracked unit lock copy under infra/live/.
# Globals: repo_root, live_dir
# Arguments: none
# Outputs: one line per removed file on stdout; fails on a tracked copy
main() {
  local file
  if [[ "$#" -ne 0 ]]; then
    echo "remove-unit-lock-copies: takes no arguments" >&2
    return 1
  fi
  # `**` skips hidden directories, so nothing inside `.terragrunt-cache`.
  shopt -s globstar nullglob
  for file in "${live_dir}"/**/.terraform.lock.hcl; do
    if git -C "${repo_root}" ls-files --error-unmatch -- "${file}" > /dev/null 2>&1; then
      echo "remove-unit-lock-copies: ${file#"${repo_root}/"} is tracked; only module locks are committed" >&2
      return 1
    fi
    rm -f -- "${file}"
    echo "remove-unit-lock-copies: removed ${file#"${repo_root}/"}"
  done
}

main "$@"
