#!/usr/bin/env bash
# Fill the OpenTofu filesystem mirror (infra/.provider-mirror, gitignored)
# with the provider zips pinned in infra/provider-mirror.sha256. Each zip comes
# from the release of matabar/terraform-provider-<type> tagged v<version> and
# lands in the packed layout under registry.opentofu.org/matabar/<type>/. A zip
# whose SHA-256 differs from its pin is deleted and the script fails; a zip
# already in the mirror with the right SHA-256 is kept, and zips that are no
# longer pinned are removed. Takes no arguments. Runs before any
# authentication in CI (docs/infrastructure/github-repositories.md).
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

repo_root="$(git rev-parse --show-toplevel)"
readonly repo_root
readonly pins="${repo_root}/infra/provider-mirror.sha256"
readonly mirror="${repo_root}/infra/.provider-mirror"
readonly host="registry.opentofu.org"
readonly namespace="matabar"
readonly sha_re='^[0-9a-f]{64}$'
readonly name_re='^terraform-provider-([a-z0-9]+)_([0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?)_(linux_amd64|darwin_arm64)\.zip$'

# Print the SHA-256 of a file.
# Arguments: the file path
# Outputs: the hex digest on stdout
sha256_of() {
  local digest
  digest="$(sha256sum "$1")"
  echo "${digest%% *}"
}

# Make sure one pinned zip is in the mirror with its pinned SHA-256.
# Globals: mirror, host, namespace, name_re, BASH_REMATCH
# Arguments: the pinned SHA-256, the asset name
# Outputs: progress on stdout; fails on a download error or a mismatch
fetch_one() {
  local want="$1" name="$2" type version dir dest part url got
  [[ "${name}" =~ ${name_re} ]]
  type="${BASH_REMATCH[1]}"
  version="${BASH_REMATCH[2]}"
  dir="${mirror}/${host}/${namespace}/${type}"
  dest="${dir}/${name}"
  mkdir -p "${dir}"

  if [[ -f "${dest}" ]]; then
    got="$(sha256_of "${dest}")"
    if [[ "${got}" == "${want}" ]]; then
      echo "provider-mirror: ${name} already present, SHA-256 OK"
      return 0
    fi
  fi

  url="https://github.com/${namespace}/terraform-provider-${type}/releases/download/v${version}/${name}"
  part="${dest}.part"
  rm -f "${dest}" "${part}"
  echo "provider-mirror: downloading ${url}"
  if ! curl --fail --silent --show-error --location --proto '=https' \
    --tlsv1.2 --retry 3 --output "${part}" "${url}"; then
    rm -f "${part}"
    echo "provider-mirror: download failed: ${url}" >&2
    return 1
  fi
  got="$(sha256_of "${part}")"
  if [[ "${got}" != "${want}" ]]; then
    rm -f "${part}"
    echo "provider-mirror: SHA-256 mismatch for ${name}: pinned ${want}, downloaded ${got}" >&2
    return 1
  fi
  mv "${part}" "${dest}"
  echo "provider-mirror: ${name} SHA-256 OK"
}

# Read the pins, fetch each zip, then remove zips that are no longer pinned.
# Globals: pins, mirror, host, namespace, sha_re, name_re
# Arguments: none
# Outputs: progress on stdout; fails on a malformed pin, a download error or a
#   mismatch
main() {
  local line sha name extra file
  local -a wanted=()
  if [[ "$#" -ne 0 ]]; then
    echo "provider-mirror: takes no arguments" >&2
    return 1
  fi
  while IFS= read -r line || [[ -n "${line}" ]]; do
    [[ -z "${line}" || "${line}" == \#* ]] && continue
    read -r sha name extra <<< "${line}"
    if [[ ! "${sha}" =~ ${sha_re} || ! "${name:-}" =~ ${name_re} || -n "${extra:-}" ]]; then
      echo "provider-mirror: malformed line in ${pins}: ${line}" >&2
      return 1
    fi
    fetch_one "${sha}" "${name}"
    wanted+=("${name}")
  done < "${pins}"

  shopt -s nullglob
  for file in "${mirror}/${host}/${namespace}"/*/*; do
    if [[ ! " ${wanted[*]} " == *" ${file##*/} "* ]]; then
      echo "provider-mirror: removing ${file##*/}, which is not pinned"
      rm -f "${file}"
    fi
  done
}

main "$@"
