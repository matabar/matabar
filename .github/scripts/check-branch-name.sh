#!/usr/bin/env bash
# Fail when a branch name breaks the convention in AGENTS.md (Workflow & Git,
# "Branching"): a short lowercase kebab-case name with no prefix (letters,
# digits, single hyphens, no slash), for example `branch-name-check`. The
# kind of change lives in the pull request title, so the name carries no
# type. `main` is not a working branch. Dependabot's own branches
# (dependabot/...) pass only when Dependabot is the author, so the prefix is
# not a way around the rule.
# Usage: check-branch-name.sh [branch] [author]
#   branch  defaults to the current branch; a detached HEAD passes.
#   author  the pull request author, or the pusher on a push (CI only).
# Run by the `branch` job in pr-checks.yml and the Lefthook pre-push hook.
set -euo pipefail

branch="${1:-$(git branch --show-current)}"
author="${2:-}"
max=50

if [ -z "$branch" ]; then
  echo "Detached HEAD: no branch name to check."
  exit 0
fi

if [[ "$branch" == dependabot/* && "$author" == "dependabot[bot]" ]]; then
  echo "Dependabot branch '$branch' passes."
  exit 0
fi

if [ "$branch" != main ] && [ "${#branch}" -le "$max" ] && [[ "$branch" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo "Branch name '$branch' follows the convention."
  exit 0
fi

echo "Branch name '$branch' breaks the convention: use a short lowercase kebab-case name with no prefix and no slash, at most $max characters (for example branch-name-check), and never main. See AGENTS.md, Workflow & Git, \"Branching\"." >&2
echo "To rename: git branch -m '<name>', then push the new branch and open the pull request from it." >&2
exit 1
