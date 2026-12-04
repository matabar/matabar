#!/usr/bin/env bash
# Fail when a commit message's first line is not a Conventional Commits
# subject with an allowed type and scope. The types and scopes are read from
# the `title` job in .github/workflows/pr-checks.yml, the one list that
# AGENTS.md (Workflow & Git, "Commit scopes") keeps in sync, so this check and
# the pull request title check cannot drift apart.
# Usage: check-commit-message.sh <message-file> [workflow-file]
# Run by the Lefthook commit-msg hook. Git's own subjects for merges,
# `git revert` and autosquash (fixup!, squash!, amend!) pass: squash merges
# keep only the pull request title on main, and the title job checks it.
set -euo pipefail

message_file="${1:?usage: check-commit-message.sh <message-file> [workflow-file]}"
workflow="${2:-$(git rev-parse --show-toplevel)/.github/workflows/pr-checks.yml}"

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
if [ -z "$types" ] || [ -z "$scopes" ]; then
  echo "Could not read the types and scopes from $workflow (title job)." >&2
  exit 1
fi

# First line that is not a comment (git strips `#` lines after the hook).
subject=$(grep -v '^#' "$message_file" | sed -n '/[^[:space:]]/{p;q;}')

if [[ "$subject" =~ ^(Merge\ |Revert\ \"|fixup!\ |squash!\ |amend!\ ) ]]; then
  echo "Git-generated subject: '$subject' passes."
  exit 0
fi

pattern="^(${types})(\((${scopes})\))?!?: [^[:space:]].*$"
if [[ "$subject" =~ $pattern ]]; then
  echo "Commit subject follows Conventional Commits."
  exit 0
fi

echo "Commit subject '$subject' breaks the convention: use <type>(<scope>): <description>, scope optional." >&2
echo "Types: ${types//|/, }. Scopes: ${scopes//|/, }. See AGENTS.md, Workflow & Git, \"Commits\" and \"Commit scopes\"." >&2
exit 1
