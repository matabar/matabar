#!/usr/bin/env bash
# Run a command with the dev shell's tools (flake.nix, pinned by flake.lock),
# for local entry points that may start outside it: the Lefthook pre-commit
# hook (a GUI git client or an IDE commits without the shell) and the Claude
# Code hooks in .claude/settings.json (a session started outside the shell).
#
# - Already in this repository's dev shell (MATABAR_DEV_SHELL, set by
#   flake.nix, also under direnv): run the command as is.
# - Otherwise, with nix on the PATH: run it in the dev shell's environment as
#   `nix print-dev-env` wrote it to .dev-shell/ in this checkout (gitignored),
#   with a bash from the flake's pinned nixpkgs. Nothing is evaluated on such
#   a call, and .dev-shell/profile is a Nix GC root, so a garbage collection
#   does not delete the tools.
# - Otherwise: run it as is, with whatever the PATH has (Nix is a contributor
#   requirement; a missing tool then fails with "command not found").
#
# Building .dev-shell/ (a fresh clone, a garbage-collected store before this
# root existed, or a change to flake.nix or flake.lock) can take minutes, far
# longer than a Claude Code hook may run, and a hook that is killed mid-build
# would abort it and start over on the next call, forever (#503). So the build
# runs in the background, in its own process group with its output in
# .dev-shell/build.log, and outlives the hook that started it. A lock keeps
# it to one build at a time; two can still overlap when launchers clear a dead
# build's lock together, and each build is written to be safe alongside
# another (its own temporary file; only older profile generations are
# dropped). While it runs, a call runs on the previous build if there is one
# (stale tools for a few minutes after a flake.lock bump); with none, it waits
# up to COLD_WAIT_TENTHS tenths of a second and then fails with a message to
# retry: exit 1, or 2 with --block (a PreToolUse hook's blocking exit, so the
# approval gate refuses the call and Claude reads the reason). The next call
# after the build ends runs normally, so a session never deadlocks.
#
# The marker says only "a matabar dev shell": one loaded from another checkout
# (a worktree on an older flake.lock) is trusted too, so its tools are used.
# Runs under macOS's bash 3.2 (/usr/bin/env bash outside the dev shell).
#
# Usage: dev-shell.sh [--block] <command> [args...]
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311); bash 3.2
# (macOS /bin/bash) has no such option and runs without it.
shopt -s inherit_errexit 2> /dev/null || true

# How long a call with no build at all waits for one, in tenths of a second:
# well under the hooks' 10 s timeout (.claude/settings.json).
readonly COLD_WAIT_TENTHS=50
# A build lock older than this is left over from a killed build.
readonly STALE_LOCK_MINUTES=60
# Runs "$@" in the environment file "$1" in a fresh bash, then deletes the
# temporary directory the file creates on every load (NIX_BUILD_TOP), as
# `nix develop` does. stdin is passed through for the hooks' JSON input.
# shellcheck disable=SC2016 # expanded by the inner bash, not here
readonly RUNNER='source "$1" || exit 1
shift
status=0
"$@" || status=$?
[[ -z "${NIX_BUILD_TOP:-}" ]] || rm -rf -- "${NIX_BUILD_TOP}"
exit "${status}"'

# Prints the fingerprint of the files the dev shell is built from.
# Arguments: the checkout root
# Outputs: the fingerprint on stdout
fingerprint() {
  cat "$1/flake.nix" "$1/flake.lock" | cksum
}

# Says whether a build of the dev shell exists (current or not).
# Arguments: the state directory
# Returns: 0 when its environment file, bash and GC root are all present
is_built() {
  [[ -f "$1/env.sh" && -x "$1/bash/bin/bash" && -e "$1/profile" ]]
}

# Says whether a build is running, and clears a lock left by a dead one.
# Globals: STALE_LOCK_MINUTES
# Arguments: the lock directory
# Returns: 0 while a build holds the lock
build_running() {
  local lock="$1" pid="" old=""
  [[ -d "${lock}" ]] || return 1
  old="$(find "${lock}" -maxdepth 0 -mmin "+${STALE_LOCK_MINUTES}")"
  if [[ -n "${old}" ]]; then
    rm -rf -- "${lock}"
    return 1
  fi
  if [[ -f "${lock}/pid" ]]; then
    pid="$(cat "${lock}/pid")"
    if [[ -n "${pid}" ]] && ! kill -0 "${pid}" 2> /dev/null; then
      rm -rf -- "${lock}"
      return 1
    fi
  fi
  # No pid yet: the launcher that took the lock is about to write it.
  return 0
}

# Builds the dev shell into the state directory and releases the lock. Runs
# in the background, so it reports only to the build log (its stdout).
# Globals: build_lock, build_env (set here: the EXIT trap runs after the
#   locals are gone)
# Arguments: the checkout root, the state directory, the fingerprint
# Outputs: progress and errors on stdout and stderr
build() {
  local root="$1" state="$2" print="$3" current="" number="" link=""
  build_lock="${state}/build.lock"
  build_env="$(mktemp "${state}/env.sh.XXXXXX")"
  trap 'rm -rf -- "${build_lock}" "${build_env}"' EXIT
  echo "dev-shell: building the dev shell of ${root}"
  nix print-dev-env --profile "${state}/profile" "${root}" > "${build_env}"
  nix build --inputs-from "${root}" --out-link "${state}/bash" "nixpkgs#bash^out"
  mv -f "${build_env}" "${state}/env.sh"
  printf '%s\n' "${print}" > "${state}/fingerprint"
  # Drop the profile's older generations, so only the current build stays a
  # GC root. Only lower numbers go: a build running alongside may have made a
  # newer one that the profile points to.
  current="$(readlink "${state}/profile")"
  current="${current#profile-}"
  current="${current%-link}"
  for link in "${state}"/profile-*-link; do
    number="${link##*/profile-}"
    number="${number%-link}"
    if [[ "${number}" =~ ^[0-9]+$ && "${current}" =~ ^[0-9]+$ ]] && ((number < current)); then
      rm -f -- "${link}"
    fi
  done
  echo "dev-shell: done"
}

# Starts a background build unless one is running.
# Arguments: the checkout root, the state directory, the fingerprint
start_build() {
  local root="$1" state="$2" print="$3" lock="$2/build.lock"
  mkdir -p "${state}"
  # shellcheck disable=SC2310 # build_running returns a status; no set -e inside
  if build_running "${lock}"; then
    return 0
  fi
  # Another launcher may take the lock between the check and here.
  mkdir "${lock}" 2> /dev/null || return 0
  # Job control puts the build in its own process group, so killing the hook
  # (and its group) on a timeout does not stop it; no file descriptor of the
  # hook stays open in it, so the hook's caller does not wait for it.
  set -m
  build "${root}" "${state}" "${print}" < /dev/null > "${state}/build.log" 2>&1 &
  set +m
  # Written whole and then renamed, so no launcher reads a half-written pid.
  printf '%s\n' "$!" > "${lock}/pid.new" 2> /dev/null || true
  mv -f "${lock}/pid.new" "${lock}/pid" 2> /dev/null || true
}

# Runs the command in the built environment; does not return.
# Globals: RUNNER
# Arguments: the state directory, the command and its arguments
run_in_env() {
  local state="$1"
  shift
  exec "${state}/bash/bin/bash" --noprofile --norc -c "${RUNNER}" dev-shell "${state}/env.sh" "$@"
}

# Globals: COLD_WAIT_TENTHS, MATABAR_DEV_SHELL, BASH_SOURCE
# Arguments: [--block] and the command with its arguments
# Outputs: the command's output, or a message on stderr when the dev shell is
#   not built yet
main() {
  local not_ready=1 root="" state="" print="" built="" waited=0
  if [[ "${1:-}" == "--block" ]]; then
    not_ready=2
    shift
  fi
  [[ "$#" -gt 0 ]] || {
    echo "usage: dev-shell.sh [--block] <command> [args...]" >&2
    exit 2
  }

  if [[ -n "${MATABAR_DEV_SHELL:-}" ]] || ! command -v nix > /dev/null 2>&1; then
    exec "$@"
  fi

  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  state="${root}/.dev-shell"
  print="$(fingerprint "${root}")"

  if [[ -f "${state}/fingerprint" ]]; then
    built="$(cat "${state}/fingerprint")"
  fi

  # shellcheck disable=SC2310 # is_built returns a status; no set -e inside
  if is_built "${state}" && [[ "${built}" == "${print}" ]]; then
    run_in_env "${state}" "$@"
  fi
  start_build "${root}" "${state}" "${print}"
  # shellcheck disable=SC2310 # as above
  if is_built "${state}"; then
    run_in_env "${state}" "$@"
  fi

  while [[ -d "${state}/build.lock" ]] && ((waited < COLD_WAIT_TENTHS)); do
    sleep 0.1
    waited=$((waited + 1))
  done
  # shellcheck disable=SC2310 # as above
  if is_built "${state}"; then
    run_in_env "${state}" "$@"
  fi

  if [[ -d "${state}/build.lock" ]]; then
    echo "dev-shell.sh: the dev shell is not built yet; it is building in the background (log: ${state}/build.log). Retry in a minute; this call did not run." >&2
  else
    echo "dev-shell.sh: building the dev shell failed (log: ${state}/build.log); run 'nix develop' in a terminal to see why. This call did not run." >&2
  fi
  exit "${not_ready}"
}

main "$@"
