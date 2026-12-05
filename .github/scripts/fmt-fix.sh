#!/usr/bin/env bash
# Format OpenTofu and Terragrunt files in place (the write-mode counterpart of
# the `fmt` check). With no argument, format everything under infra/. With a
# comma-separated list of repository-relative paths, format only those files
# (the pre-commit hook passes the staged ones; an entry with characters outside
# [A-Za-z0-9._/-] is refused, nothing is formatted); other extensions are ignored.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

repo_root="$(git rev-parse --show-toplevel)"
readonly repo_root
cd "${repo_root}/infra"

files="${1:-}"
readonly files
if [[ -z "${files}" ]]; then
  tofu fmt -recursive .
  terragrunt hcl format
  exit 0
fi

IFS=, read -r -a list <<< "${files}"
for f in "${list[@]}"; do
  case "${f}" in
    *[!A-Za-z0-9._/-]*)
      echo "fmt-fix: refusing path with characters outside [A-Za-z0-9._/-]: ${f}" >&2
      exit 1
      ;;
  esac
done
for f in "${list[@]}"; do
  rel="${f#infra/}"
  [[ -f "${rel}" ]] || continue
  case "${rel}" in
    *.tf) tofu fmt "${rel}" ;;
    *.hcl) terragrunt hcl format --file "${rel}" ;;
  esac
done
