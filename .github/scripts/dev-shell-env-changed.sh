#!/usr/bin/env bash
# Write whether the pull request changes an input of the repo:dev-shell-env
# target (flake.nix, flake.lock, the generator or the committed environment)
# to $GITHUB_OUTPUT as `dev_shell` (true or false; stdout when unset), so the
# dev-shell-env job, which evaluates nixpkgs, runs only then. Nx's affected
# detection works per project, and the repo project owns every root file, so
# it cannot say this on its own. The file list is the target's `inputs` in
# project.json, the one list. Uses NX_BASE and NX_HEAD, which nrwl/nx-set-shas
# exports.
#
# Usage: dev-shell-env-changed.sh
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

# Globals: NX_BASE, NX_HEAD, GITHUB_OUTPUT
# Outputs: dev_shell=true|false to $GITHUB_OUTPUT (stdout when unset); reads
#   the target's inputs from project.json
main() {
  local list
  list="$(jq -r '.targets["dev-shell-env"].inputs[]
    | if type == "string" and startswith("{workspaceRoot}/") then
        ltrimstr("{workspaceRoot}/")
      else error("unexpected input: \(.)") end' project.json)"
  local -a files
  mapfile -t files <<< "${list}"
  [[ "${#files[@]}" -gt 0 ]] || {
    echo "dev-shell-env-changed: repo:dev-shell-env has no inputs" >&2
    exit 1
  }

  local changed=false
  git diff --quiet "${NX_BASE:?}" "${NX_HEAD:?}" -- "${files[@]}" \
    || changed=true
  echo "dev_shell=${changed}" >> "${GITHUB_OUTPUT:-/dev/stdout}"
}

main "$@"
