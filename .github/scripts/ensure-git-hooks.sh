#!/usr/bin/env bash
# Repair this clone's git hooks when the dev shell starts (the shellHook in
# flake.nix calls it), so hooks run without a manual `lefthook install`:
#
# - A repository-local core.hooksPath that points at a folder that does not
#   exist (for example .githooks, left over from the hand-written hooks that
#   Lefthook replaced) makes git run no hooks, and Lefthook refuses to install
#   while it is set. It is unset, then the hooks are installed.
# - No core.hooksPath and no Lefthook hooks in the hooks folder: install them.
# - A core.hooksPath that points at an existing folder, or that comes from a
#   global or system config, belongs to the user: only a warning is printed.
#
# It stays quiet when nothing needs doing, never fails the shell (every problem
# is a warning and exit 0), and does nothing in CI, inside a git hook (the
# hook may be the thing running it through dev-shell.sh), outside a git work
# tree, or when the Lefthook binary is not installed yet (it hints at
# `bun install` once).
#
# Usage: ensure-git-hooks.sh
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly tag="matabar:"

# Prints a warning on stderr.
# Arguments: the message
warn() {
  echo "${tag} $*" >&2
}

# Whether the hooks folder holds a hook installed by Lefthook.
# Arguments: the hooks folder
# Returns: 0 when its commit-msg hook mentions lefthook
has_lefthook_hooks() {
  grep -qs lefthook "$1/commit-msg"
}

# Installs the hooks with the project's pinned Lefthook.
# Arguments: the repository root
install_hooks() {
  local root="$1"
  if [[ ! -e "${root}/node_modules/.bin/lefthook" ]]; then
    warn "git hooks are not installed: run 'bun install --frozen-lockfile --ignore-scripts' and re-enter the shell"
    return 0
  fi
  (cd "${root}" && bun --bun lefthook install > /dev/null) \
    || warn "'bun --bun lefthook install' failed; run it by hand"
}

# Globals: CI, GIT_INDEX_FILE
# Outputs: warnings on stderr; changes only this clone's .git/config and hooks
main() {
  # Skip CI, hooks and anything that is not a work tree.
  [[ -z "${CI:-}" && -z "${GIT_INDEX_FILE:-}" ]] || return 0
  local root
  root="$(git rev-parse --show-toplevel 2> /dev/null)" || return 0

  local effective local_path
  effective="$(git -C "${root}" config --get core.hooksPath || true)"
  local_path="$(git -C "${root}" config --local --get core.hooksPath || true)"

  if [[ -n "${effective}" ]]; then
    local resolved="${effective}"
    [[ "${resolved}" = /* ]] || resolved="${root}/${resolved}"
    [[ ! -d "${resolved}" ]] || {
      has_lefthook_hooks "${resolved}" && return 0
      warn "core.hooksPath is ${effective}, so the repository's git hooks do not run; unset it and run 'bun --bun lefthook install'"
      return 0
    }
    if [[ -z "${local_path}" ]]; then
      warn "core.hooksPath (${effective}) is set outside this repository and points at a missing folder, so git hooks do not run; unset it there"
      return 0
    fi
    git -C "${root}" config --local --unset core.hooksPath
    warn "removed core.hooksPath=${local_path} (missing folder) from .git/config"
    install_hooks "${root}"
    return 0
  fi

  local hooks
  hooks="$(git -C "${root}" rev-parse --path-format=absolute --git-path hooks)"
  has_lefthook_hooks "${hooks}" || install_hooks "${root}"
}

main "$@"
