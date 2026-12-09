#!/usr/bin/env bash
# Fail when the repository root, .github/ or docs/ holds a README.md, in any
# letter case. GitHub shows the README of the repository named after its owner
# on that owner's profile, and its README lookup reads the root, .github/ and
# docs/, so none of them may hold one; docs/index.md is the overview (issues
# #407 and #427). The repo:lint target runs this from the repository root, and
# it checks the working tree so a local run matches CI.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

# main fails when README.md, in any letter case, exists in a lookup directory.
# Globals: none. Arguments: none. Outputs: a message on stdout or stderr.
main() {
  local dir entry
  local -a found=()
  for dir in . .github docs; do
    [[ -d "${dir}" ]] || continue
    for entry in "${dir}"/*; do
      if [[ "${entry##*/}" =~ ^[Rr][Ee][Aa][Dd][Mm][Ee]\.[Mm][Dd]$ ]]; then
        found+=("${entry#./}")
      fi
    done
  done
  if ((${#found[@]} > 0)); then
    echo "GitHub shows a README on the owner profile; remove: ${found[*]}." \
      "The repository overview is docs/index.md (issues #407, #427)." >&2
    exit 1
  fi
  echo "No README.md at the root, under .github/ or under docs/."
}

main "$@"
