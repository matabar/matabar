#!/usr/bin/env bash
#
# Deletes leftover branches in this repository. A branch is a leftover when it
# is not the default branch, not protected, not the head or the base of an
# open pull request, and either
#   - still points at the head commit of a closed or merged pull request from
#     the same repository and was not pushed after it closed, or
#   - has had no push and no commit for MIN_IDLE_HOURS (the newer of its last
#     push, from the repository activity API, and its head commit date).
# Each deletion is a `git push` with a lease on the commit the run saw, so a
# push that moves the branch during the run is not lost. It is logged with
# that commit, so a branch can be restored with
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
# Prints when a branch was last pushed, from the repository activity API.
# Globals:
#   REPO
# Arguments:
#   Branch name.
# Outputs:
#   Seconds since the epoch to stdout, 0 when the API has no push for it.
#######################################
last_push() {
  local ref
  local pushed

  ref="$(encode_ref "$1")"
  pushed="$(gh api "repos/${REPO}/activity?ref=refs/heads/${ref}&per_page=1" \
    --jq '.[0].timestamp // empty')"
  if [[ -z "${pushed}" ]]; then
    echo 0
    return 0
  fi
  date -d "${pushed}" +%s
}

#######################################
# Prints a commit's committer date.
# Globals:
#   REPO
# Arguments:
#   Commit SHA.
# Outputs:
#   Seconds since the epoch to stdout.
#######################################
commit_date() {
  local committed

  committed="$(gh api "repos/${REPO}/commits/$1" --jq '.commit.committer.date')"
  date -d "${committed}" +%s
}

#######################################
# Deletes one branch, or logs it in a dry run. Right before, it checks again
# that the branch has not moved and that no open pull request uses it, in
# case one was opened during the run; the push's lease then refuses the
# deletion if the branch moved after that check. A pull request opened in
# the moment between the check and the push is not caught; the log keeps
# the commit for a restore.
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

  # matching-refs answers [] rather than 404 for a branch deleted meanwhile.
  ref="$(encode_ref "${name}")"
  current="$(BRANCH="refs/heads/${name}" \
    gh api "repos/${REPO}/git/matching-refs/heads/${ref}" \
    --jq '.[] | select(.ref == env.BRANCH) | .object.sha')"
  if [[ -z "${current}" ]]; then
    echo "Skipped ${name}: already deleted."
    return 0
  fi
  open="$(BRANCH="${name}" gh api "repos/${REPO}/pulls?state=open&per_page=100" \
    --paginate \
    --jq '.[] | select((.head.repo.full_name == env.REPO and .head.ref == env.BRANCH)
      or .base.ref == env.BRANCH) | .number')"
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

#######################################
# Lists the branches and open and closed pull requests, then keeps or
# deletes each branch by the rule in the header.
# Globals:
#   REPO
#   MIN_IDLE_HOURS
#   SUMMARY
# Arguments:
#   None.
# Outputs:
#   One log line per branch to stdout; deletions to the job summary.
#######################################
main() {
  local default_branch
  local in_use
  local closed
  local branches
  local now
  local name
  local sha
  local protected
  local match
  local pr
  local closed_at
  local pushed
  local last
  local idle_hours

  default_branch="$(gh api "repos/${REPO}" --jq '.default_branch')"
  # Heads and bases of open pull requests from this repository, one per line.
  in_use="$(gh api "repos/${REPO}/pulls?state=open&per_page=100" --paginate \
    --jq '.[] | (select(.head.repo.full_name == env.REPO) | .head.ref), .base.ref')"
  # "<branch> <sha> <number> <closed_at>" for each closed or merged pull
  # request from this repository; a branch name has no spaces.
  closed="$(gh api "repos/${REPO}/pulls?state=closed&per_page=100" --paginate \
    --jq '.[] | select(.head.repo.full_name == env.REPO)
      | "\(.head.ref) \(.head.sha) \(.number) \(.closed_at)"')"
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
    pushed="$(last_push "${name}")"
    # The latest closed pull request at this commit, if any.
    match="$(awk -v name="${name}" -v sha="${sha}" \
      '$1 == name && $2 == sha { print $3, $4 }' <<< "${closed}" \
      | sort -k2,2 | tail -n 1)"
    if [[ -n "${match}" ]]; then
      pr="${match%% *}"
      closed_at="$(date -d "${match#* }" +%s)"
      # A push after the close (a restore of the same commit) falls to the
      # idle rule, so a restored branch is kept for the idle window.
      if ((pushed <= closed_at)); then
        delete_branch "${name}" "${sha}" "pull request #${pr} is closed or merged"
        continue
      fi
    fi
    last="$(commit_date "${sha}")"
    if ((pushed > last)); then
      last="${pushed}"
    fi
    idle_hours="$(((now - last) / 3600))"
    if ((idle_hours >= MIN_IDLE_HOURS)); then
      delete_branch "${name}" "${sha}" "no push or commit for ${idle_hours} hours"
    else
      echo "Kept ${name}: active ${idle_hours} hours ago."
    fi
  done <<< "${branches}"
}

main "$@"
