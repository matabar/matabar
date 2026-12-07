#!/usr/bin/env bash
# Pre-commit hook (lefthook.yml, when flake.nix or flake.lock is staged):
# regenerate the committed CI dev shell environment through the Nx target
# repo:dev-shell-env-fix and stage it, so the commit carries both. Generating
# builds an x86_64-linux derivation, so on any other machine it only warns:
# the dev-shell-env job then fails on the pull request and names the target
# to run on x86_64-linux (for example in a Claude Code cloud session).
#
# Usage: dev-shell-env-hook.sh
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly env_file='.github/dev-shell/x86_64-linux.env'

# Globals: env_file
# Outputs: a warning on stderr when the machine is not x86_64-linux;
#   otherwise regenerates env_file and stages it with git add
main() {
  local system
  system="$(uname -sm)"
  if [[ "${system}" != 'Linux x86_64' ]]; then
    echo "pre-commit: ${env_file} is generated on x86_64-linux only; run" \
      "'bun --bun nx run repo:dev-shell-env-fix' there before merging" >&2
    return 0
  fi
  bun --bun nx run repo:dev-shell-env-fix
  git add -- "${env_file}"
}

main "$@"
