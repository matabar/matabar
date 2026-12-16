#!/usr/bin/env bash
#
# Fails when a branch name breaks Conventional Branch 1.1.0
# (https://conventionalbranch.org/), the convention in AGENTS.md (Workflow &
# Git, "Branching"): `<type>/<description>`, where the type is one of the
# purpose types (`feature`, `bugfix`, `hotfix`, `release`, `chore`), and the
# description is lowercase letters, digits, hyphens and dots, with no leading,
# trailing or consecutive hyphens or dots, for example
# `feature/issue-123-new-login` or `release/v1.2.0`. The spec's trunk names
# (`master`, `develop`) are not used here and `main` is not a working branch.
# The spec's optional AI agent source prefixes (`ai/`, `claude/`, `codex/`,
# `copilot/`, `cursor/`) are rejected on purpose, by the owner's decision:
# agents name branches like everyone else, by purpose. Keep AI_PREFIXES below
# and AGENTS.md in step with this list.
#
# Dependabot's own branches (`dependabot/...`) pass only when Dependabot is the
# author, so the prefix is not a way around the rule. The local pre-push hook
# has no author to check, so it passes `--local`, which lets a `dependabot/...`
# branch through (an agent pushing a fix onto one); CI still checks the author.
#
# Usage: check-branch-name.sh [--local] [branch] [author]
#   --local  the local pre-push hook: a `dependabot/...` branch passes.
#   branch   defaults to the current branch; a detached HEAD passes.
#   author   the pull request author (CI only).
# Run by the `conventions` job in pr-checks.yml and the Lefthook pre-push hook.

set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311). These run from
# Git hooks, possibly on a system bash older than 4.4 that lacks the option, so
# a missing option is tolerated; CI always has it.
shopt -s inherit_errexit 2> /dev/null || true

readonly TYPES='feature|bugfix|hotfix|release|chore'
readonly AI_PREFIXES='ai|claude|codex|copilot|cursor'
# Each hyphen-separated segment is lowercase letters or digits, optionally
# followed by dot-separated runs of them (the spec's grammar).
readonly SEGMENT='[a-z0-9]+(\.[a-z0-9]+)*'
readonly BRANCH_PATTERN="^(${TYPES})/${SEGMENT}(-${SEGMENT})*\$"

#######################################
# Checks one branch name and reports the result.
# Globals:
#   AI_PREFIXES
#   BRANCH_PATTERN
# Arguments:
#   Branch name, empty for a detached HEAD.
#   Author login, may be empty.
#   "local" when run by the pre-push hook, which has no author.
# Outputs:
#   The result to stdout, or the reason and a fix to stderr.
# Returns:
#   0 if the name follows the convention, 1 otherwise.
#######################################
check_branch() {
  local branch="$1"
  local author="$2"
  local mode="${3:-}"

  if [[ -z "${branch}" ]]; then
    echo "Detached HEAD: no branch name to check."
    return 0
  fi

  if [[ "${branch}" == dependabot/* ]]; then
    if [[ "${author}" == "dependabot[bot]" || "${mode}" == local ]]; then
      echo "Dependabot branch '${branch}' passes."
      return 0
    fi
  fi

  if [[ "${branch}" =~ ^(${AI_PREFIXES})/ ]]; then
    echo "Branch name '${branch}' uses an AI agent source prefix, which this repository rejects: name it by purpose (feature/, bugfix/, hotfix/, release/ or chore/), for example feature/add-login-page. See AGENTS.md, Workflow & Git, \"Branching\"." >&2
    echo "To rename: git branch -m '<type>/<description>', then push the new branch and open the pull request from it." >&2
    return 1
  fi

  if [[ "${branch}" =~ ${BRANCH_PATTERN} ]]; then
    echo "Branch name '${branch}' follows the convention."
    return 0
  fi

  local hint=''
  case "${branch}" in
    feat/*) hint=" The short type feat/ is not accepted: rename it to feature/." ;;
    fix/*) hint=" The short type fix/ is not accepted: rename it to bugfix/." ;;
  esac
  echo "Branch name '${branch}' breaks Conventional Branch 1.1.0: use <type>/<description> with a type of feature, bugfix, hotfix, release, or chore, and a description of lowercase letters, digits, hyphens and dots with no leading, trailing or consecutive hyphens or dots (for example feature/add-login-page or release/v1.2.0); main is not a working branch.${hint} See https://conventionalbranch.org/ and AGENTS.md, Workflow & Git, \"Branching\"." >&2
  echo "To rename: git branch -m '<type>/<description>', then push the new branch and open the pull request from it." >&2
  return 1
}

#######################################
# Checks the given branch, or the current one.
# Arguments:
#   Optional --local flag (first).
#   Optional branch name (default: the current branch).
#   Optional author login.
# Outputs:
#   The result of check_branch.
# Returns:
#   The status of check_branch.
#######################################
main() {
  local branch
  local mode=''
  if [[ "${1:-}" == --local ]]; then
    mode=local
    shift
  fi
  if [[ $# -ge 1 ]]; then
    branch="$1"
  else
    branch="$(git branch --show-current)"
  fi
  check_branch "${branch}" "${2:-}" "${mode}"
}

main "$@"
