#!/usr/bin/env bash
# Fail when the repository root holds a README.md, in any letter case. GitHub
# shows a root README.md of the repository named after its owner on that
# owner's profile, so the repository README lives at .github/README.md
# instead (issue #407). The repo:lint target runs this from the repository
# root, and it checks the working tree so a local run matches CI.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

# main fails when a root entry named README.md, in any letter case, exists.
# Globals: none. Arguments: none. Outputs: a message on stdout or stderr.
main() {
  local entry
  local -a found=()
  for entry in *; do
    if [[ "${entry,,}" == "readme.md" ]]; then
      found+=("${entry}")
    fi
  done
  if ((${#found[@]} > 0)); then
    echo "The repository root must not hold ${found[*]}." \
      "The repository README is .github/README.md (issue #407)." >&2
    exit 1
  fi
  echo "The repository root holds no README.md."
}

main "$@"
