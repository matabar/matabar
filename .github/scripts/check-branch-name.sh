#!/usr/bin/env bash
#
# Fails when a branch name breaks the convention in AGENTS.md (Workflow &
# Git, "Branching"): a short lowercase kebab-case name with no prefix
# (letters, digits, single hyphens, no slash), for example
# `branch-name-check`. The kind of change lives in the pull request title, so
# the name carries no type. `main` is not a working branch. Claude Code cloud
# sessions may only push to `claude/...`, so `claude/<name>` passes with the
# same name rule. Dependabot's own branches (`dependabot/...`) pass only when
# Dependabot is the author, so the prefix is not a way around the rule.
#
# Usage: check-branch-name.sh [branch] [author]
#   branch  defaults to the current branch; a detached HEAD passes.
#   author  the pull request author (CI only).
# Run by the `branch` job in pr-checks.yml and the Lefthook pre-push hook.

set -euo pipefail

readonly MAX_LENGTH=50
readonly NAME_PATTERN='^[a-z0-9]+(-[a-z0-9]+)*$'

#######################################
# Checks one branch name and reports the result.
# Globals:
#   MAX_LENGTH
#   NAME_PATTERN
# Arguments:
#   Branch name, empty for a detached HEAD.
#   Author login, may be empty.
# Outputs:
#   The result to stdout, or the reason and a fix to stderr.
# Returns:
#   0 if the name follows the convention, 1 otherwise.
#######################################
check_branch() {
  local branch="$1"
  local author="$2"
  local name

  if [[ -z "${branch}" ]]; then
    echo "Detached HEAD: no branch name to check."
    return 0
  fi

  if [[ "${branch}" == dependabot/* && "${author}" == "dependabot[bot]" ]]; then
    echo "Dependabot branch '${branch}' passes."
    return 0
  fi

  name="${branch#claude/}"
  if [[ "${branch}" != main && "${#name}" -le "${MAX_LENGTH}" && "${name}" =~ ${NAME_PATTERN} ]]; then
    echo "Branch name '${branch}' follows the convention."
    return 0
  fi

  echo "Branch name '${branch}' breaks the convention: use a short lowercase kebab-case name with no prefix and no slash, at most ${MAX_LENGTH} characters (for example branch-name-check), and never main; Claude Code cloud sessions use claude/<name>. See AGENTS.md, Workflow & Git, \"Branching\"." >&2
  echo "To rename: git branch -m '<name>', then push the new branch and open the pull request from it." >&2
  return 1
}

#######################################
# Checks the given branch, or the current one.
# Arguments:
#   Optional branch name (default: the current branch).
#   Optional author login.
# Outputs:
#   The result of check_branch.
# Returns:
#   The status of check_branch.
#######################################
main() {
  local branch
  if [[ $# -ge 1 ]]; then
    branch="$1"
  else
    branch="$(git branch --show-current)"
  fi
  check_branch "${branch}" "${2:-}"
}

main "$@"
