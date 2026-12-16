#!/usr/bin/env bash
#
# Fails when a commit message or pull request title breaks the convention in
# AGENTS.md (Workflow & Git, "Commits"): Conventional Commits for the form,
# Google's CL description practice for the content
# (https://google.github.io/eng-practices/review/developer/cl-descriptions.html).
#   - First line: <type>(<scope>): <description>, scope optional, `!` before
#     the colon for a breaking change; at most 72 characters; the description
#     is an imperative phrase ("add", not "added" or "adds") that starts in
#     lowercase and does not end with a period.
#   - Commit messages only: a body, when there is one, is separated from the
#     first line by a blank line.
# The types and scopes are read from the `conventions` job in
# .github/workflows/pr-checks.yml, the one list, so the hook and the title
# check cannot drift apart.
#
# Usage:
#   check-commit-message.sh <message-file>   (Lefthook commit-msg hook)
#   check-commit-message.sh --title <title>  (the `conventions` job)
# In a commit message, Git's own subjects for merges, `git revert` and
# autosquash (fixup!, squash!, amend!) pass, and an empty message is left to
# Git: squash merges keep only the pull request title on main, and the title
# job checks it.

set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311). These run from
# Git hooks, possibly on a system bash older than 4.4 that lacks the option, so
# a missing option is tolerated; CI always has it.
shopt -s inherit_errexit 2> /dev/null || true

readonly MAX_LENGTH=72
WORKFLOW="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/pr-checks.yml"
readonly WORKFLOW

#######################################
# Prints the reason a message fails, with a pointer to the rule, and exits.
# Arguments:
#   The reason.
# Outputs:
#   The reason to stderr.
#######################################
fail() {
  echo "$1" >&2
  echo "See AGENTS.md, Workflow & Git, \"Commits\" and \"Commit scopes\"." >&2
  exit 1
}

#######################################
# Reads one `<key>: |` list under the title action's `with:`.
# Globals:
#   WORKFLOW
# Arguments:
#   The key (types or scopes).
# Outputs:
#   The entries joined with `|` to stdout.
#######################################
read_list() {
  awk -v key="$1" '
    $0 ~ "^[[:space:]]+" key ":[[:space:]]*\\|[[:space:]]*$" { on = 1; next }
    on && /^[[:space:]]+[a-z]+[[:space:]]*$/ { gsub(/[[:space:]]/, ""); out = out (out ? "|" : "") $0; next }
    on { exit }
    END { print out }
  ' "${WORKFLOW}"
}

#######################################
# Prints a commit message's lines as Git will keep them: without `#`
# comment lines, the scissors section and leading blank lines.
# Arguments:
#   The message file.
# Outputs:
#   The lines to stdout.
#######################################
message_lines() {
  sed '/^# -* >8 -*$/,$d' "$1" \
    | { grep -v '^#' || true; } \
    | sed '/[^[:space:]]/,$!d'
}

#######################################
# Checks a first line (subject or title).
# Globals:
#   MAX_LENGTH
#   WORKFLOW
# Arguments:
#   The first line.
# Outputs:
#   The reason to stderr when it fails.
#######################################
check_subject() {
  local subject="$1"
  local types scopes pattern description first_word

  types="$(read_list types)"
  scopes="$(read_list scopes)"
  if [[ -z "${types}" || -z "${scopes}" ]]; then
    fail "Could not read the types and scopes from ${WORKFLOW} (conventions job)."
  fi

  pattern="^(${types})(\((${scopes})\))?!?: (.*)$"
  if [[ ! "${subject}" =~ ${pattern} ]]; then
    fail "'${subject}' is not <type>(<scope>): <description>. Types: ${types//|/, }. Scopes (optional): ${scopes//|/, }."
  fi
  description="${BASH_REMATCH[4]}"

  if [[ "${#subject}" -gt "${MAX_LENGTH}" ]]; then
    fail "'${subject}' is ${#subject} characters; keep the first line at most ${MAX_LENGTH}, with details in the body."
  fi
  if [[ ! "${description}" =~ ^[a-z0-9] ]]; then
    fail "'${description}' must start with a lowercase letter or a digit, right after ': '."
  fi
  if [[ "${description}" == *. ]]; then
    fail "'${description}' must not end with a period."
  fi

  first_word="${description%% *}"
  case "${first_word}" in
    added | adds | adding | changed | changes | changing | created | creates | creating | deleted | deletes | deleting | fixed | fixes | fixing | improved | improves | improving | made | makes | making | moved | moves | moving | removed | removes | removing | renamed | renames | renaming | updated | updates | updating | used | uses | using)
      fail "'${first_word}' is not imperative: write the description as a command (\"add\", \"fix\", \"remove\"), so it reads \"this change will <description>\"."
      ;;
    *) ;;
  esac
}

#######################################
# Checks a pull request title, or the commit message in a file.
# Arguments:
#   Either --title and the title, or the message file.
# Outputs:
#   The result to stdout, or the reason to stderr (through fail).
# Returns:
#   0 when the message follows the convention; fail exits 1 otherwise.
#######################################
main() {
  local lines subject second

  if [[ "${1:-}" == "--title" ]]; then
    check_subject "${2:?usage: check-commit-message.sh --title <title>}"
    echo "'$2' follows the convention."
    return 0
  fi

  lines="$(message_lines "${1:?usage: check-commit-message.sh <message-file> | --title <title>}")"
  subject="$(sed -n 1p <<< "${lines}")"
  second="$(sed -n 2p <<< "${lines}")"

  if [[ ! "${subject}" =~ [^[:space:]] ]]; then
    return 0
  fi
  if [[ "${subject}" =~ ^(Merge\ |Revert\ \"|fixup!\ |squash!\ |amend!\ ) ]]; then
    echo "Git-generated subject passes."
    return 0
  fi

  if [[ "${subject}" =~ ^[Mm]erge ]]; then
    fail "'${subject}' is a hand-written merge subject. Keep Git's own (git merge --no-edit origin/main, subject starting \"Merge \") or rebase."
  fi
  check_subject "${subject}"
  if [[ "${second}" =~ [^[:space:]] ]]; then
    fail "Leave a blank line between the first line and the body."
  fi
  echo "'${subject}' follows the convention."
}

main "$@"
