#!/usr/bin/env bash
# Fail when an `oven/bun` image in apps/home/Dockerfile differs from the Bun of
# the dev shell (`bun --version`, pinned by flake.lock): the image runs the same
# Bun that the checks run. Every FROM line and every line that mentions oven/bun
# (any case) must be exactly `FROM oven/bun:<version>-slim` or `FROM oven/bun:<version>-slim AS
# <name>`; any other form (a --platform flag, a registry prefix, a digest, a
# different variant, lowercase `from`, CRLF) fails, so no stage can slip past.
# Takes no arguments. Run from the repo root.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly dockerfile="apps/home/Dockerfile"
want="$(bun --version)"
readonly want

lines="$(grep -n -i -E 'oven/bun|^[[:space:]]*from[[:space:]]' "${dockerfile}" || true)"
[[ -n "${lines}" ]] || {
  echo "check-bun-tag: no oven/bun image in ${dockerfile}" >&2
  exit 1
}

status=0
while IFS= read -r entry; do
  n="${entry%%:*}"
  line="${entry#*:}"
  if [[ "${line}" =~ ^FROM\ oven/bun:([0-9]+\.[0-9]+\.[0-9]+)-slim(\ AS\ [A-Za-z0-9_-]+)?$ ]]; then
    tag="${BASH_REMATCH[1]}"
    if [[ "${tag}" != "${want}" ]]; then
      echo "check-bun-tag: ${dockerfile}:${n} uses oven/bun:${tag}-slim but the dev shell has Bun ${want}; set the tag to ${want}" >&2
      status=1
    fi
  else
    echo "check-bun-tag: ${dockerfile}:${n} is not in the form 'FROM oven/bun:<version>-slim [AS <name>]': ${line}" >&2
    status=1
  fi
done <<< "${lines}"
[[ "${status}" -eq 0 ]] && echo "check-bun-tag: ${dockerfile} follows the dev shell's Bun ${want}"
exit "${status}"
