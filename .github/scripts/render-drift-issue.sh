#!/usr/bin/env bash
# Render the body of the drift issue in the shape of the intent form
# (.github/ISSUE_TEMPLATE/intent.yml), so a drift finding enters the same
# loop as any other change request: the owner triages it (fix now, schedule,
# or dismiss) and a pull request closes it.
#
# Input is the plan log that terragrunt-ci.sh writes (plan.txt, one line per
# Terragrunt log entry, prefixed with `[<unit path>]`). The drifting units are
# the lines terragrunt-ci.sh counts as changes: a `Plan: N to ...` summary
# with N > 0, or a failed check block. No published action renders an issue
# body from a log, hence this script.
#
# Env: PLAN_LOG   path to plan.txt
#      OUT        path of the Markdown file to write
#      GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID   (set by Actions)
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

: "${PLAN_LOG:?path to plan.txt}"
: "${OUT:?path of the issue body}"

readonly run_url="${GITHUB_SERVER_URL:-}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}"
readonly changes='Plan: .*\b[1-9][0-9]* to (import|add|change|destroy)|Check block assertion failed'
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

# Read the drifting units from the plan log and write the issue body.
# Globals: PLAN_LOG, OUT, run_url, changes, log_limit
# Outputs: the issue body to OUT; the findings on stdout
main() {
  local findings units size truncated
  # One line per finding: "- `<unit>`: <plan summary or failed check>".
  # grep exits 1 when nothing matches (a log format Terragrunt changed): fall
  # back to the log instead of failing the run.
  # shellcheck disable=SC2016 # The backticks are Markdown, not a command.
  findings="$({ grep -E "${changes}" "${PLAN_LOG}" || true; } \
    | sed -nE \
      -e 's/^[^[]*\[([^]]+)\].*(Plan: .*)$/- `\1`: \2/p' \
      -e 's/^[^[]*\[([^]]+)\].*Check block assertion failed.*$/- `\1`: a check block assertion failed/p' \
    | sort -u)"
  if [[ -z "${findings}" ]]; then
    findings="- No unit could be read from the log; see the plan log below."
  fi
  # shellcheck disable=SC2016 # The backticks are Markdown, not a command.
  units="$(printf '%s\n' "${findings}" | sed -nE 's/^- (`[^`]+`):.*/- \1/p' | sort -u)"

  size="$(wc -c < "${PLAN_LOG}")"
  truncated=""
  if ((size > log_limit)); then
    truncated=" The log is cut at ${log_limit} bytes; the full log is the run's \`terragrunt-plan\` artifact."
  fi

  {
    cat << EOF
_Opened by the daily drift plan (\`.github/workflows/drift.yml\`) in the shape of the change request (intent) form. Run: ${run_url}_

### Problem

The live state no longer matches the code. The scheduled plan of every CI-managed unit reports changes in:

${findings}

The plan log below is the evidence.

### Proposed outcome

The code and the live state match again: a plan of every CI-managed unit (the Drift workflow, run from the Actions tab) reports no changes, and this issue closes itself on the next clean drift run.

### Affected users and systems

${units:-- See the plan log below.}

### Constraints

- Every cloud resource and setting is managed by OpenTofu; nothing is fixed in the console (\`AGENTS.md\`, "Infrastructure Conventions"). A change made outside code is brought into code (with an \`import\` block where something exists) or reverted by applying the code, through a pull request and the Deploy workflow.
- Never apply the \`project-checks\` unit; a failed check is fixed in the project or in the API list in \`infra/live/prod/env.hcl\` (\`docs/infrastructure/plan-deploy-drift.md\`, "Project checks").
- This repository is public: no personal data and no secrets in comments or pull requests.

### Open questions

- For each unit above: bring the live change into code, or revert it by applying the code?
- Triage: fix now, schedule, or dismiss (close as not planned with the reason; the next drift run opens a new issue while the drift lasts).

<details>
<summary>Plan log</summary>

Full plan of every CI-managed unit.${truncated}

\`\`\`\`\`
EOF
    print_log "${truncated}"
    printf '\n`````\n\n</details>\n'
  } > "${OUT}"

  echo "Drift issue body written to ${OUT}:"
  printf '%s\n' "${findings}"
}

main "$@"
