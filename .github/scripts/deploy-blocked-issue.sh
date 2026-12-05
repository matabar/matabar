#!/usr/bin/env bash
# Report a Deploy run that applied nothing because its plan destroys or
# replaces resources (deploy.yml, `report` job). Two steps of that job call it:
#
#   render  write the issue body, in the shape of the intent form
#           (.github/ISSUE_TEMPLATE/intent.yml), from the plan log that
#           terragrunt-ci.sh writes, listing the units whose plan destroys
#   stop    print an error annotation naming the issue and exit 1, so the run
#           fails and GitHub notifies the owner
#
# The units are the lines terragrunt-ci.sh counts as destroys: a `Plan: ...`
# summary with a non-zero `to destroy` (a replacement counts there too). No
# published action renders an issue body from a log or fails a job with a
# message, hence this script.
#
# Env (render): PLAN_LOG  path to plan.txt
#               OUT       path of the Markdown file to write
# Env (stop):   ISSUE     number of the issue that was opened or updated
# Env (both):   GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID (Actions)
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly repo_url="${GITHUB_SERVER_URL:-}/${GITHUB_REPOSITORY:-}"
readonly run_url="${repo_url}/actions/runs/${GITHUB_RUN_ID:-}"
readonly destroys='Plan: .*\b[1-9][0-9]* to destroy'
# GitHub rejects issue bodies over 65536 characters; the sections above the
# log stay well below the rest.
readonly log_limit=55000

# Print the log, cut at whole lines when it is too long (a byte cut could
# split a multi-byte character such as OpenTofu's box drawing).
# Globals: PLAN_LOG, log_limit
# Arguments: non-empty when the log is too long and must be cut
# Outputs: the log, on stdout
print_log() {
  if [[ -n "$1" ]]; then
    head -c "${log_limit}" "${PLAN_LOG}" | sed '$d'
  else
    cat "${PLAN_LOG}"
  fi
}

# Read the destroying units from the plan log and write the issue body.
# Globals: PLAN_LOG, OUT, run_url, destroys, log_limit
# Outputs: the issue body to OUT; the findings on stdout
render() {
  local findings size truncated
  : "${PLAN_LOG:?path to plan.txt}"
  : "${OUT:?path of the issue body}"
  # One line per unit: "- `<unit>`: <plan summary>". grep exits 1 when nothing
  # matches (a log format Terragrunt changed): fall back to the log.
  # shellcheck disable=SC2016 # The backticks are Markdown, not a command.
  findings="$({ grep -E "${destroys}" "${PLAN_LOG}" || true; } \
    | sed -nE 's/^[^[]*\[([^]]+)\].*(Plan: .*)$/- `\1`: \2/p' \
    | sort -u)"
  if [[ -z "${findings}" ]]; then
    findings="- No unit could be read from the log; see the plan log below."
  fi

  size="$(wc -c < "${PLAN_LOG}")"
  truncated=""
  if ((size > log_limit)); then
    truncated=" The log is cut at ${log_limit} bytes; the full log is the run's \`terragrunt-plan\` artifact."
  fi

  {
    cat << EOF
_Opened by the Deploy workflow (\`.github/workflows/deploy.yml\`) in the shape of the change request (intent) form. Run: ${run_url}_

### Problem

Deploy applied nothing: its plan destroys or replaces resources, and Deploy never does that without the owner. The units whose plan destroys:

${findings}

The plan log below is the evidence. Until this is resolved, every Deploy run on \`main\` plans these units again (it diffs from the last successful run) and stops here.

### Proposed outcome

Either the destroy was not intended and a pull request changes the code so the plan no longer destroys anything (the next Deploy then applies everything and closes this issue), or it is intended and the owner runs Deploy by hand with \`allow_destroy\` set, which applies this plan and closes this issue.

### Affected users and systems

${findings}

### Constraints

- A manual run plans every CI-managed unit, so read its \`plan\` job before its \`apply\` job runs: \`allow_destroy\` lets every destroy in that plan through. Start it from the Actions tab (Deploy, Run workflow, tick \`allow_destroy\`) or with \`gh workflow run deploy.yml --ref main -f allow_destroy=true\`.
- A unit deleted from the code is never destroyed by CI (\`--filter-allow-destroy\` is never passed); this issue is about resources inside units that still exist.
- This repository is public: no personal data and no secrets in comments or pull requests.

### Open questions

- For each unit above: is the destroy or replacement intended?

<details>
<summary>Plan log</summary>

Plan of the units this Deploy run selected.${truncated}

\`\`\`\`\`
EOF
    print_log "${truncated}"
    printf '\n`````\n\n</details>\n'
  } > "${OUT}"

  echo "Blocked deploy issue body written to ${OUT}:"
  printf '%s\n' "${findings}"
}

# Fail the step with an annotation that links the issue.
# Globals: ISSUE, repo_url
# Outputs: an error annotation on stdout; exits 1
stop() {
  : "${ISSUE:?number of the issue}"
  echo "::error title=Deploy blocked::The plan destroys or replaces resources, so nothing was applied. See ${repo_url}/issues/${ISSUE}"
  exit 1
}

# Globals: none
# Arguments: render or stop
main() {
  case "${1:-}" in
    render) render ;;
    stop) stop ;;
    *)
      echo "usage: $0 render|stop" >&2
      exit 2
      ;;
  esac
}

main "$@"
