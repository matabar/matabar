#!/usr/bin/env bash
# Check the dev-shell-env artifact that a pull request's `dev-shell-env` job
# uploads (pr-checks.yml) after it regenerated .github/dev-shell/x86_64-linux.env,
# before dev-shell-env-commit.yml commits it. The artifact comes from a run
# of pull request code, so it is untrusted: it passes only when the directory
# holds exactly one regular file named x86_64-linux.env, at most 256 KiB, in
# the shape dev-shell-env.sh writes (a `#` comment, `realise <store path>` or
# `env NAME=value` on each line, printable ASCII only), with at least one
# realise and one env line. Nothing in it is run here. Writes `found=true`
# to $GITHUB_OUTPUT (stdout when unset) when the file passes, `found=false`
# when the directory is missing or empty (the run regenerated nothing), and
# fails on anything else. Plain bash, so it runs without the dev shell.
#
# Usage: dev-shell-env-artifact.sh <download directory>
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly file_name='x86_64-linux.env'
readonly max_bytes=262144
readonly store_path_re='^/nix/store/[a-z0-9]{32}-[A-Za-z0-9+._?=-]+$'
readonly env_re='^[A-Za-z_][A-Za-z0-9_]*=[ -~]*$'
readonly comment_re='^#( [ -~]*)?$'

# Prints an error on stderr and exits.
# Arguments: the message
die() {
  echo "dev-shell-env-artifact: $*" >&2
  exit 1
}

# Writes found=<value> to $GITHUB_OUTPUT, or to stdout when it is unset.
# Globals: GITHUB_OUTPUT
# Arguments: true or false
write_found() {
  echo "found=$1" >> "${GITHUB_OUTPUT:-/dev/stdout}"
}

# Fails unless every line of the file has the generated shape.
# Globals: store_path_re, env_re, comment_re
# Arguments: the file
check_lines() {
  local file="$1"
  local line realise=0 env=0
  while IFS= read -r line || [[ -n "${line}" ]]; do
    case "${line}" in
      'realise '*)
        [[ "${line#realise }" =~ ${store_path_re} ]] \
          || die "bad realise line: ${line}"
        realise=$((realise + 1))
        ;;
      'env '*)
        [[ "${line#env }" =~ ${env_re} ]] || die "bad env line: ${line}"
        env=$((env + 1))
        ;;
      *)
        [[ "${line}" =~ ${comment_re} ]] || die "unexpected line: ${line}"
        ;;
    esac
  done < "${file}"
  [[ "${realise}" -gt 0 && "${env}" -gt 0 ]] \
    || die "the file lists no store paths or no variables"
}

# Globals: file_name, max_bytes
# Arguments: the download directory
main() {
  local dir="${1:-}"
  [[ -n "${dir}" ]] || die "usage: dev-shell-env-artifact.sh <directory>"
  if [[ ! -e "${dir}" ]]; then
    write_found false
    return 0
  fi
  [[ -d "${dir}" && ! -L "${dir}" ]] || die "${dir} is not a directory"

  local -a entries
  shopt -s nullglob dotglob
  entries=("${dir}"/*)
  shopt -u nullglob dotglob
  if [[ "${#entries[@]}" -eq 0 ]]; then
    write_found false
    return 0
  fi
  [[ "${#entries[@]}" -eq 1 && "${entries[0]}" == "${dir}/${file_name}" ]] \
    || die "the artifact must hold ${file_name} only"

  local file="${entries[0]}"
  [[ -f "${file}" && ! -L "${file}" ]] || die "${file_name} is not a file"
  local size
  size="$(wc -c < "${file}")"
  [[ "${size}" -le "${max_bytes}" ]] || die "${file_name} is over ${max_bytes} bytes"
  check_lines "${file}"
  write_found true
}

main "$@"
