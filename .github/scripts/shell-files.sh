#!/usr/bin/env bash
# Run a tool on every shell script that git tracks, for the `repo:fmt`,
# `repo:lint` and `repo:fmt-fix` Nx targets (project.json), for example
# `shell-files.sh shellcheck`. Fails when git cannot list the files or finds
# none, so a target never passes without checking anything.
#
# Usage: shell-files.sh <tool> [args...]
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

listing="$(mktemp)"
readonly listing
trap 'rm -f "${listing}"' EXIT

# Globals: listing
# Arguments: the tool and its arguments; the file names are appended
# Outputs: whatever the tool prints; exits with its status
main() {
  local -a files=()
  [[ "$#" -gt 0 ]] || {
    echo "usage: shell-files.sh <tool> [args...]" >&2
    exit 2
  }
  git ls-files -z -- '*.sh' > "${listing}"
  while IFS= read -r -d '' f; do
    files+=("${f}")
  done < "${listing}"
  if ((${#files[@]} == 0)); then
    echo "shell-files: git lists no *.sh file" >&2
    exit 1
  fi
  "$@" "${files[@]}"
}

main "$@"
