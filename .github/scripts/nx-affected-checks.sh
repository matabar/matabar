#!/usr/bin/env bash
# Run `nx affected` with the given arguments (the check targets, and any Nx
# option such as --parallel) and, when it fails, list the failed tasks in the
# job's step summary, so a red `checks` job says which targets failed without
# opening the log. The exit status is Nx's own. The static output style puts
# every task's output in the step log (Nx's default style outside a terminal
# keeps a failed task's log in a local file the runner throws away) and ends
# a failed run with the failed task ids under a "Failed tasks:" heading, and
# the stopped ones under "Tasks stopped before they finished:"; no published
# action reads them, hence this script.
#
# Arguments: passed to `bun --bun nx affected --output-style=static`
# Env: GITHUB_STEP_SUMMARY   the step summary file (set by Actions; stdout
#                            when unset, as in a local run)
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"

# Print the task ids listed under a heading of Nx's run summary.
# Globals: none
# Arguments: the heading text, the path of the run log
# Outputs: one task id per line, on stdout
tasks_under() {
  sed 's/\x1b\[[0-9;]*m//g' "$2" | awk -v heading="$1" '
    index($0, heading) { listing = 1; next }
    listing && /^[[:space:]]*- [^[:space:]]+:[^[:space:]]+[[:space:]]*$/ { print $2; next }
    listing && /[^[:space:]]/ { listing = 0 }
  '
}

# Print task ids as a Markdown list, one item each, skipping empty lines.
# Globals: none
# Arguments: the text to put after each task id
# Inputs: task ids, one per line, on stdin
# Outputs: the list, on stdout
list_tasks() {
  local task
  while IFS= read -r task; do
    if [[ -n "${task}" ]]; then
      echo "- \`${task}\`$1"
    fi
  done
}

# Write the failed and stopped tasks to the step summary.
# Globals: summary
# Arguments: the path of the run log
# Outputs: Markdown, appended to the summary file
write_summary() {
  local failed stopped
  failed=$(tasks_under 'Failed tasks:' "$1")
  stopped=$(tasks_under 'Tasks stopped before they finished:' "$1")
  {
    echo '### Failed checks'
    echo
    if [[ -z "${failed}${stopped}" ]]; then
      echo 'Nx failed before it listed a failed task; see the step log.'
    fi
    list_tasks '' <<< "${failed}"
    list_tasks ' (stopped before it finished)' <<< "${stopped}"
  } >> "${summary}"
}

# Run Nx, then write the summary when it failed.
# Globals: none
# Arguments: passed to `bun --bun nx affected`
# Outputs: Nx's output, on stdout; returns Nx's exit status
main() {
  local log status=0
  log=$(mktemp)
  bun --bun nx affected --output-style=static "$@" 2>&1 | tee "${log}" || status=$?
  if ((status != 0)); then
    write_summary "${log}"
  fi
  rm -f -- "${log}"
  return "${status}"
}

main "$@"
