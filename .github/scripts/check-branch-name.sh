#!/usr/bin/env bash
# Fail when a branch name breaks the convention in AGENTS.md (Workflow & Git,
# "Branching"): feature/<name>, where <name> is lowercase kebab-case
# (letters, digits, single hyphens). Dependabot's own branches
# (dependabot/...) pass only when the pull request author is
# dependabot[bot], so the prefix is not a way around the rule.
# Usage: check-branch-name.sh [branch] [author]
#   branch  defaults to the current branch; a detached HEAD passes.
#   author  the pull request author's login (CI only).
# Run by the `branch` job in pr-checks.yml and the Lefthook pre-push hook.
set -euo pipefail

branch="${1:-$(git branch --show-current)}"
author="${2:-}"

if [ -z "$branch" ]; then
  echo "Detached HEAD: no branch name to check."
  exit 0
fi

if [[ "$branch" =~ ^feature/[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo "Branch name '$branch' follows the convention."
  exit 0
fi

if [[ "$branch" == dependabot/* && "$author" == "dependabot[bot]" ]]; then
  echo "Dependabot branch '$branch' passes."
  exit 0
fi

echo "Branch name '$branch' breaks the convention: use feature/<name>, with <name> in lowercase kebab-case (for example feature/branch-name-check). See AGENTS.md, Workflow & Git, \"Branching\"." >&2
echo "To rename: git branch -m 'feature/<name>', then push the new branch and open the pull request from it." >&2
exit 1
