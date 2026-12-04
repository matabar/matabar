#!/usr/bin/env bash
# Fail when an `oven/bun` tag in apps/home/Dockerfile differs from the Bun of
# the dev shell (`bun --version`, pinned by flake.lock): the image runs the same
# Bun that the checks run. Takes no arguments. Run from the repo root.
set -euo pipefail

dockerfile="apps/home/Dockerfile"
want="$(bun --version)"

tags="$(sed -n 's/^FROM oven\/bun:\([^ ]*\)-slim\( .*\)\{0,1\}$/\1/p' "$dockerfile")"
[ -n "$tags" ] || { echo "check-bun-tag: no 'FROM oven/bun:<version>-slim' line in $dockerfile" >&2; exit 1; }

status=0
while IFS= read -r tag; do
  if [ "$tag" != "$want" ]; then
    echo "check-bun-tag: $dockerfile uses oven/bun:$tag-slim but the dev shell has Bun $want; set the tag to $want" >&2
    status=1
  fi
done <<<"$tags"
[ "$status" -eq 0 ] && echo "check-bun-tag: $dockerfile follows the dev shell's Bun $want"
exit "$status"
