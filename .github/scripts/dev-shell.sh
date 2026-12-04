#!/usr/bin/env bash
# Run a command with the dev shell's tools (flake.nix, pinned by flake.lock),
# for local entry points that may start outside it: the Lefthook pre-commit
# hook (a GUI git client or an IDE commits without the shell) and the Claude
# Code hooks in .claude/settings.json (a session started outside the shell).
#
# - Already in this repository's dev shell (MATABAR_DEV_SHELL, set by
#   flake.nix, also under direnv): run the command as is.
# - Otherwise, with nix on the PATH: run it through `nix develop` on this
#   checkout (about 0.2 s once the shell has been built; about 1 s on the
#   first call after tracked files change, then cached again). Nix with
#   flakes turned off makes this fail, and the approval gate then blocks.
# - Otherwise: run it as is, with whatever the PATH has (Nix is a contributor
#   requirement; a missing tool then fails with "command not found").
#
# The marker says only "a matabar dev shell": one loaded from another checkout
# (a worktree on an older flake.lock) is trusted too, so its tools are used.
# The first call outside the shell after a fresh clone or a flake.lock bump
# downloads the tools and can outlast a hook's timeout; run `nix develop` once
# after pulling to build the shell first.
#
# Usage: dev-shell.sh <command> [args...]
set -euo pipefail

[[ "$#" -gt 0 ]] || {
  echo "usage: dev-shell.sh <command> [args...]" >&2
  exit 2
}

if [[ -n "${MATABAR_DEV_SHELL:-}" ]] || ! command -v nix > /dev/null 2>&1; then
  exec "$@"
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly root
readonly root
exec nix develop "${root}" --command "$@"
