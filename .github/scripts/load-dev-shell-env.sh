#!/usr/bin/env bash
# Load the dev shell in a GitHub Actions job from its environment file
# (written by dev-shell-env.sh; the dev-shell composite restores it from the
# Actions cache or generates it), without evaluating flake.nix: fetch the
# store paths it lists from the binary cache (cache.nixos.org, signatures
# checked by Nix as for `nix develop`), then
# export its variables to the later steps as nicknovitski/nix-develop did:
# PATH entries go to $GITHUB_PATH (before the host's, skipping ones already on
# it or missing), XDG_DATA_DIRS is prepended to the host's value, and every
# other variable that differs from the host goes to $GITHUB_ENV. The
# shellHook is not run (it does nothing in CI). Needs only bash, coreutils and
# Nix (cachix/install-nix-action), so the dev-shell composite calls it before
# any tool is on the PATH.
#
# The file is parsed, never sourced: only `realise` and `env` lines count.
#
# Usage: load-dev-shell-env.sh <environment file>
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

# Prints an error on stderr and exits.
# Arguments: the message
die() {
  echo "load-dev-shell-env: $*" >&2
  exit 1
}

# Adds the dev shell's PATH entries before the host's, in order.
# Globals: PATH, GITHUB_PATH
# Arguments: the dev shell's PATH
add_path() {
  local -a entries
  IFS=: read -r -a entries <<< "$1"
  local i entry
  # $GITHUB_PATH prepends each line, so write the entries last to first.
  for ((i = ${#entries[@]} - 1; i >= 0; i--)); do
    entry="${entries[i]}"
    [[ ":${PATH}:" != *":${entry}:"* && -d "${entry}" ]] || continue
    echo "${entry}" >> "${GITHUB_PATH}"
  done
}

# Fills host_env with the host's exported variables, before any local
# variable of main can shadow one of them.
# Globals: host_env
read_host_env() {
  local snapshot entry
  snapshot="$(mktemp)"
  env -0 > "${snapshot}"
  while IFS= read -r -d '' entry; do
    host_env["${entry%%=*}"]="${entry#*=}"
  done < "${snapshot}"
  rm -f -- "${snapshot}"
}

# Globals: host_env, GITHUB_ENV, GITHUB_PATH
# Arguments: the environment file
main() {
  local env_file="${1:-}"
  [[ -n "${env_file}" ]] || die "usage: load-dev-shell-env.sh <file>"
  local system
  system="$(uname -sm)"
  [[ "${system}" == 'Linux x86_64' ]] \
    || die "${env_file} is for x86_64-linux only"
  [[ -f "${env_file}" ]] || die "${env_file} is missing"
  [[ -n "${GITHUB_ENV:-}" && -n "${GITHUB_PATH:-}" ]] \
    || die "GITHUB_ENV and GITHUB_PATH must be set (GitHub Actions only)"

  local -a paths=() vars=()
  local kind rest line
  while IFS= read -r line; do
    kind="${line%% *}"
    rest="${line#* }"
    case "${kind}" in
      '#' | '') ;;
      realise) paths+=("${rest}") ;;
      env) vars+=("${rest}") ;;
      *) die "unknown line in ${env_file}: ${line}" ;;
    esac
  done < "${env_file}"
  [[ "${#paths[@]}" -gt 0 && "${#vars[@]}" -gt 0 ]] \
    || die "${env_file} lists no store paths or variables"

  # Substitutes only: a path missing from the cache fails here, nothing builds.
  nix-store --realise --no-gc-warning --option max-jobs 0 "${paths[@]}" \
    > /dev/null

  local name value host
  for line in "${vars[@]}"; do
    name="${line%%=*}"
    value="${line#*=}"
    case "${name}" in
      PATH) add_path "${value}" ;;
      XDG_DATA_DIRS)
        host="${host_env[XDG_DATA_DIRS]-}"
        echo "XDG_DATA_DIRS=${value}${host:+:${host}}" >> "${GITHUB_ENV}"
        ;;
      *)
        [[ "${host_env[${name}]-}" != "${value}" ]] || continue
        echo "${name}=${value}" >> "${GITHUB_ENV}"
        ;;
    esac
  done
}

declare -A host_env=()
read_host_env
main "$@"
