#!/usr/bin/env bash
#
# Deletes leftover branches in this repository. A branch is a leftover when it
# is not the default branch, not protected, not the head or the base of an
# open pull request, and either
#   - still points at the head commit of a closed or merged pull request from
#     the same repository, or
#   - has had no push and no commit for MIN_IDLE_HOURS (the newer of its last
#     push, from the repository activity API, and its head commit date).
# Each deletion is a `git push` with a lease on the commit the run saw, so a
# push that lands during the run is never lost, and it is logged with that
# commit, so a branch can be restored with
# `git push origin <sha>:refs/heads/<name>`. Any failed API call stops the
# run before it deletes anything it could not check. Run from a checkout of
# the repository (the push needs a Git directory). Run by the `cleanup` job in
# .github/workflows/branch-cleanup.yml; see docs/development/branch-cleanup.md.
#
# Env: GITHUB_REPOSITORY    owner/name
#      GH_TOKEN             token with contents: write, pull-requests: read
#      DRY_RUN              "true" to only log what would be deleted
#      MIN_IDLE_HOURS       idle window, default 24
#      GITHUB_STEP_SUMMARY  optional; the deletions are appended to it

set -euo pipefail
# Keep `set -e` inside command substitutions, so a failed call in `$(...)`
# stops the run instead of yielding an empty value.
shopt -s inherit_errexit

# Exported so the jq filters can read it as env.REPO.
export REPO="${GITHUB_REPOSITORY:?owner/name}"
readonly REPO
readonly DRY_RUN="${DRY_RUN:-false}"
readonly MIN_IDLE_HOURS="${MIN_IDLE_HOURS:-24}"
readonly SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/null}"

#######################################
# Encodes a branch name for a REST path, one segment at a time.
# Arguments:
#   Branch name.
# Outputs:
#   The encoded name to stdout.
#######################################
encode_ref() {
  jq -rn --arg ref "$1" '$ref | split("/") | map(@uri) | join("/")'
}

#######################################
# Prints the latest of a branch's last push and its head commit date.
# Globals:
#   REPO
# Arguments:
#   Branch name.
#   Head commit SHA.
# Outputs:
#   Seconds since the epoch to stdout.
#######################################
last_activity() {
  local name="$1"
  local sha="$2"
  local ref
  local committed
  local pushed
  local latest
  local pushed_at

  ref="$(encode_ref "${name}")"
  committed="$(gh api "repos/${REPO}/commits/${sha}" --jq '.commit.committer.date')"
  pushed="$(gh api "repos/${REPO}/activity?ref=refs/heads/${ref}&per_page=1" \
    --jq '.[0].timestamp // empty')"
  latest="$(date -d "${committed}" +%s)"
  if [[ -n "${pushed}" ]]; then
    pushed_at="$(date -d "${pushed}" +%s)"
    if ((pushed_at > latest)); then
      latest="${pushed_at}"
    fi
  fi
  echo "${latest}"
}

#######################################
# Deletes one branch, or logs it in a dry run. Right before, it checks again
# that the branch has not moved and that no open pull request uses it, in
# case one was opened during the run; the push's lease covers what happens
# after that check.
# Globals:
#   REPO (also read by jq as env.REPO)
#   DRY_RUN
#   SUMMARY
# Arguments:
#   Branch name.
#   Head commit SHA.
#   Reason, for the log.
# Outputs:
#   One log line to stdout and one to the job summary.
#######################################
delete_branch() {
  local name="$1"
  local sha="$2"
  local reason="$3"
  local ref
  local current
  local open

  ref="$(encode_ref "${name}")"
  current="$(gh api "repos/${REPO}/branches/${ref}" --jq '.commit.sha')"
  open="$(BRANCH="${name}" gh api "repos/${REPO}/pulls?state=open&per_page=100" \
    --paginate \
    --jq '.[] | select(.head.ref == env.BRANCH or .base.ref == env.BRANCH) | .number')"
  if [[ "${current}" != "${sha}" || -n "${open}" ]]; then
    echo "Kept ${name}: it moved or an open pull request uses it now."
    return 0
  fi
  if [[ "${DRY_RUN}" == "true" ]]; then
    echo "Would delete ${name} at ${sha}: ${reason}."
    echo "- would delete \`${name}\` at \`${sha}\`: ${reason}" >> "${SUMMARY}"
    return 0
  fi
  git -c credential.helper= -c credential.helper='!gh auth git-credential' \
    push --quiet --force-with-lease="refs/heads/${name}:${sha}" \
    "https://github.com/${REPO}.git" ":refs/heads/${name}"
  echo "Deleted ${name} at ${sha}: ${reason}."
  echo "- deleted \`${name}\` at \`${sha}\`: ${reason}" >> "${SUMMARY}"
}

main() {
  local default_branch
  local in_use
  local closed
  local branches
  local now
  local name
  local sha
  local protected
  local pr
  local last
  local idle_hours

  default_branch="$(gh api "repos/${REPO}" --jq '.default_branch')"
  # Heads and bases of open pull requests from this repository, one per line.
  in_use="$(gh api "repos/${REPO}/pulls?state=open&per_page=100" --paginate \
    --jq '.[] | (select(.head.repo.full_name == env.REPO) | .head.ref), .base.ref')"
  # "<branch> <sha> <number>" for each closed or merged pull request from this
  # repository; a branch name has no spaces.
  closed="$(gh api "repos/${REPO}/pulls?state=closed&per_page=100" --paginate \
    --jq '.[] | select(.head.repo.full_name == env.REPO)
      | "\(.head.ref) \(.head.sha) \(.number)"')"
  branches="$(gh api "repos/${REPO}/branches?per_page=100" --paginate \
    --jq '.[] | [.name, .commit.sha, (.protected | tostring)] | @tsv')"
  now="$(date +%s)"

  echo "## Branch cleanup" >> "${SUMMARY}"
  while IFS=$'\t' read -r name sha protected; do
    if [[ "${name}" == "${default_branch}" || "${protected}" == "true" ]]; then
      echo "Kept ${name}: default or protected."
      continue
    fi
    if grep -qxF -- "${name}" <<< "${in_use}"; then
      echo "Kept ${name}: an open pull request uses it."
      continue
    fi
    pr="$(awk -v name="${name}" -v sha="${sha}" \
      '$1 == name && $2 == sha { print $3; exit }' <<< "${closed}")"
    if [[ -n "${pr}" ]]; then
      delete_branch "${name}" "${sha}" "pull request #${pr} is closed or merged"
      continue
    fi
    last="$(last_activity "${name}" "${sha}")"
    idle_hours="$(((now - last) / 3600))"
    if ((idle_hours >= MIN_IDLE_HOURS)); then
      delete_branch "${name}" "${sha}" "no push or commit for ${idle_hours} hours"
    else
      echo "Kept ${name}: active ${idle_hours} hours ago."
    fi
  done <<< "${branches}"
}

main "$@"
