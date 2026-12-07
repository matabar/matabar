#!/usr/bin/env bash
# Commit a regenerated .github/dev-shell/x86_64-linux.env to the branch of an
# open pull request from this repository (dev-shell-env-commit.yml, after
# dev-shell-env-artifact.sh passed the file). Everything goes through the
# GitHub REST API with the dev shell GitHub App's token, so no pull request
# code is checked out or run, and the push triggers the pull request checks
# again (a push with the job's own token would not). The commit's only parent
# is the head the file was generated for, and the branch moves only by a
# fast-forward to it: when the branch moved on in the meantime, nothing is
# written and the newer head's own run regenerates. It refuses `main`, a
# branch without an open pull request from this repository, and a head that is
# already this script's commit (a second regeneration that still differs would
# loop; run repo:dev-shell-env-fix by hand then).
#
# Usage: dev-shell-env-commit.sh <validated file>
# Environment: GH_TOKEN (the App token), REPOSITORY (owner/name), BRANCH (the
#   pull request's head branch), HEAD_SHA (the head the file was made for)
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly env_path='.github/dev-shell/x86_64-linux.env'
readonly subject='chore(deps): regenerate the CI dev shell environment'
readonly body="flake.nix or flake.lock changed without ${env_path}, so the
dev-shell-env check failed. The dev-shell-env-commit workflow regenerated it
with repo:dev-shell-env-fix on x86_64-linux (#372)."
readonly branch_re='^[A-Za-z0-9][A-Za-z0-9._/-]*$'

# Prints an error on stderr and exits.
# Arguments: the message
die() {
  echo "dev-shell-env-commit: $*" >&2
  exit 1
}

# Prints the head SHA of the open pull request from this repository whose
# head is BRANCH, or nothing when there is none.
# Globals: REPOSITORY, BRANCH
pull_request_head() {
  gh api -X GET "repos/${REPOSITORY}/pulls" \
    -f state=open -f head="${REPOSITORY%%/*}:${BRANCH}" -f per_page=100 \
    | jq -r --arg repo "${REPOSITORY}" \
      '[.[] | select(.head.repo.full_name == $repo) | .head.sha] | first // empty'
}

# Globals: env_path, subject, body, branch_re, REPOSITORY, BRANCH, HEAD_SHA
# Arguments: the validated file
main() {
  local file="${1:-}"
  [[ -f "${file}" ]] || die "usage: dev-shell-env-commit.sh <file>"
  [[ -n "${GH_TOKEN:-}" && -n "${REPOSITORY:-}" ]] \
    || die "GH_TOKEN and REPOSITORY must be set"
  [[ "${BRANCH:-}" =~ ${branch_re} && "${BRANCH}" != *..* ]] \
    || die "unexpected branch name: ${BRANCH:-}"
  [[ "${BRANCH}" != main ]] || die "never writes to main"
  [[ "${HEAD_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || die "HEAD_SHA must be a SHA"

  local head
  head="$(pull_request_head)"
  [[ -n "${head}" ]] \
    || die "no open pull request from ${REPOSITORY} has head ${BRANCH}"
  if [[ "${head}" != "${HEAD_SHA}" ]]; then
    echo "dev-shell-env-commit: ${BRANCH} moved to ${head}; its own run" \
      "regenerates the file, nothing to do"
    return 0
  fi

  local commit tree message
  commit="$(gh api "repos/${REPOSITORY}/git/commits/${HEAD_SHA}")"
  tree="$(jq -r '.tree.sha' <<< "${commit}")"
  message="$(jq -r '.message' <<< "${commit}")"
  [[ "${message%%$'\n'*}" != "${subject}" ]] \
    || die "the head is already a regeneration and still differs; run" \
      "'bun --bun nx run repo:dev-shell-env-fix' on x86_64-linux and push"

  local local_blob current_blob
  local_blob="$(git hash-object -- "${file}")"
  current_blob="$(gh api -X GET "repos/${REPOSITORY}/contents/${env_path}" \
    -f ref="${HEAD_SHA}" --jq '.sha')"
  if [[ "${local_blob}" == "${current_blob}" ]]; then
    echo "dev-shell-env-commit: ${env_path} already matches; nothing to do"
    return 0
  fi

  local blob new_tree new_commit
  blob="$(base64 -w0 -- "${file}" \
    | jq -Rn '{encoding: "base64", content: input}' \
    | gh api -X POST "repos/${REPOSITORY}/git/blobs" --input - --jq '.sha')"
  [[ "${blob}" == "${local_blob}" ]] || die "the uploaded blob differs"
  new_tree="$(jq -n --arg base "${tree}" --arg path "${env_path}" \
    --arg sha "${blob}" \
    '{base_tree: $base, tree: [{path: $path, mode: "100644", type: "blob", sha: $sha}]}' \
    | gh api -X POST "repos/${REPOSITORY}/git/trees" --input - --jq '.sha')"
  new_commit="$(jq -n --arg message "${subject}"$'\n\n'"${body}" \
    --arg tree "${new_tree}" --arg parent "${HEAD_SHA}" \
    '{message: $message, tree: $tree, parents: [$parent]}' \
    | gh api -X POST "repos/${REPOSITORY}/git/commits" --input - --jq '.sha')"
  # force=false: GitHub refuses the update unless it is a fast-forward, so a
  # push to the branch since HEAD_SHA is never overwritten.
  jq -n --arg sha "${new_commit}" '{sha: $sha, force: false}' \
    | gh api -X PATCH "repos/${REPOSITORY}/git/refs/heads/${BRANCH}" \
      --input - > /dev/null
  echo "dev-shell-env-commit: committed ${new_commit} to ${BRANCH}"
}

main "$@"
