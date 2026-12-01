#!/usr/bin/env bash
# Format OpenTofu and Terragrunt files in place (the write-mode counterpart of
# the `fmt` check). With no argument, format everything under infra/. With a
# comma-separated list of repository-relative paths, format only those files
# (the pre-commit hook passes the staged ones); other extensions are ignored.
set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root/infra"

files="${1:-}"
if [ -z "$files" ]; then
  tofu fmt -recursive .
  terragrunt hcl format
  exit 0
fi

IFS=, read -r -a list <<< "$files"
for f in "${list[@]}"; do
  rel="${f#infra/}"
  [ -f "$rel" ] || continue
  case "$rel" in
    *.tf) tofu fmt "$rel" ;;
    *.hcl) terragrunt hcl format --file "$rel" ;;
  esac
done
