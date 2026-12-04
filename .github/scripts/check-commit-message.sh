#!/usr/bin/env bash
# Fail when a commit message or pull request title breaks the convention in
# AGENTS.md (Workflow & Git, "Commits"): Conventional Commits for the form,
# Google's CL description practice for the content
# (https://google.github.io/eng-practices/review/developer/cl-descriptions.html).
#   - First line: <type>(<scope>): <description>, scope optional, `!` before
#     the colon for a breaking change; at most 72 characters; the
#     description is an imperative phrase ("add", not "added" or "adds") that
#     starts in lowercase and does not end with a period.
#   - Commit messages only: a body, when there is one, is separated from the
#     first line by a blank line.
# The types and scopes are read from the `title` job in
# .github/workflows/pr-checks.yml, the one list, so the hook and the title
# check cannot drift apart.
# Usage:
#   check-commit-message.sh <message-file>   (Lefthook commit-msg hook)
#   check-commit-message.sh --title <title>  (the `title` job)
# Git's own subjects for merges, `git revert` and autosquash (fixup!,
# squash!, amend!) pass in a commit message: squash merges keep only the pull
# request title on main, and the title job checks it.
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
workflow="$root/.github/workflows/pr-checks.yml"
max=72

mode=commit
if [ "${1:-}" = "--title" ]; then
  mode=title
  subject="${2:?usage: check-commit-message.sh --title <title>}"
  second=""
else
  message_file="${1:?usage: check-commit-message.sh <message-file> | --title <title>}"
  # Git drops `#` lines and everything below the scissors line after the hook.
  lines=$(sed '/^# -* >8 -*$/,$d' "$message_file" | grep -v '^#' || true)
  # Leading blank lines are dropped by Git as well.
  lines=$(printf '%s\n' "$lines" | sed '/[^[:space:]]/,$!d')
  subject=$(printf '%s\n' "$lines" | sed -n 1p)
  second=$(printf '%s\n' "$lines" | sed -n 2p)
fi

fail() {
  echo "$1" >&2
  echo "See AGENTS.md, Workflow & Git, \"Commits\" and \"Commit scopes\"." >&2
  exit 1
}

# An empty message: leave it to Git, which aborts the commit itself.
if [ "$mode" = commit ] && [[ ! "$subject" =~ [^[:space:]] ]]; then
  exit 0
fi

if [ "$mode" = commit ] && [[ "$subject" =~ ^(Merge\ |Revert\ \"|fixup!\ |squash!\ |amend!\ ) ]]; then
  echo "Git-generated subject passes."
  exit 0
fi

# The block of `  <key>: |` lines under the title action's `with:`.
read_list() {
  awk -v key="$1" '
    $0 ~ "^[[:space:]]+" key ":[[:space:]]*\\|[[:space:]]*$" { on = 1; next }
    on && /^[[:space:]]+[a-z]+[[:space:]]*$/ { gsub(/[[:space:]]/, ""); out = out (out ? "|" : "") $0; next }
    on { exit }
    END { print out }
  ' "$workflow"
}
types=$(read_list types)
scopes=$(read_list scopes)
[ -n "$types" ] && [ -n "$scopes" ] || fail "Could not read the types and scopes from $workflow (title job)."

pattern="^(${types})(\((${scopes})\))?!?: (.*)$"
[[ "$subject" =~ $pattern ]] || fail "'$subject' is not <type>(<scope>): <description>. Types: ${types//|/, }. Scopes (optional): ${scopes//|/, }."
description="${BASH_REMATCH[4]}"

[ "${#subject}" -le "$max" ] || fail "'$subject' is ${#subject} characters; keep the first line at most $max, with details in the body."
[[ "$description" =~ ^[a-z0-9] ]] || fail "'$description' must start with a lowercase letter or a digit, right after ': '."
[[ "$description" != *. ]] || fail "'$description' must not end with a period."

first_word="${description%% *}"
case "$first_word" in
  added|adds|adding|changed|changes|changing|created|creates|creating|deleted|deletes|deleting|fixed|fixes|fixing|improved|improves|improving|made|makes|making|moved|moves|moving|removed|removes|removing|renamed|renames|renaming|updated|updates|updating|used|uses|using)
    fail "'$first_word' is not imperative: write the description as a command (\"add\", \"fix\", \"remove\"), so it reads \"this change will <description>\"." ;;
esac

if [ -n "$second" ] && [[ "$second" =~ [^[:space:]] ]]; then
  fail "Leave a blank line between the first line and the body."
fi

echo "'$subject' follows the convention."
