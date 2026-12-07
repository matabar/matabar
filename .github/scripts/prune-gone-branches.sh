#!/usr/bin/env bash
# Delete local branches whose upstream branch is gone, so the branch of a merged
# or abandoned pull request does not linger in a clone after GitHub (the
# `Branch cleanup` workflow) deleted it. `fetch.prune` drops only the
# remote-tracking refs; this removes the local branches that still point at
# them. Each deletion is printed with its commit; restore one with
# `git branch <name> <sha>`.
#
# Skipped: a branch that never had an upstream, the checked-out branch, and a
# branch checked out in another worktree. Does nothing in CI or outside a git
# work tree, never fails the caller (a problem is a warning and exit 0), and
# stays quiet when there is nothing to delete.
#
# Usage: prune-gone-branches.sh
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly tag="matabar:"

# Globals: CI
# Outputs: one line per deleted branch on stderr
main() {
  [[ -z "${CI:-}" ]] || return 0
  git rev-parse --is-inside-work-tree > /dev/null 2>&1 || return 0

  # Branches in use: the current one and those checked out in any worktree.
  local in_use
  in_use="$(git worktree list --porcelain | sed -n 's|^branch refs/heads/||p')"

  local name sha track
  while IFS=$'\t' read -r name sha track; do
    [[ "${track}" = "[gone]" ]] || continue
    if grep -qxF -- "${name}" <<< "${in_use}"; then
      continue
    fi
    if git branch -D -- "${name}" > /dev/null 2>&1; then
      echo "${tag} deleted local branch ${name} (was ${sha}); its upstream is gone" >&2
    else
      echo "${tag} could not delete local branch ${name}" >&2
    fi
  done < <(git for-each-ref --format='%(refname:short)%09%(objectname)%09%(upstream:track)' refs/heads || true)
}

main "$@"
