#!/usr/bin/env bash
# Record the mirrored fork provider's hashes in the GitHub repos module's
# committed `.terraform.lock.hcl` (`infra:provider-lock`, after
# `infra:provider-mirror`). `tofu providers lock` refuses to move a locked
# version to a new constraint, so the script first drops the provider's old
# entry from the lock (other providers' entries stay) and then locks it again
# from the filesystem mirror for both pinned platforms; a bump needs no manual
# delete (#489). On failure the lock file is restored as it was. Takes no
# arguments.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

repo_root="$(git rev-parse --show-toplevel)"
readonly repo_root
readonly module_dir="${repo_root}/infra/modules/github/repos"
readonly lock_file="${module_dir}/.terraform.lock.hcl"
readonly mirror="${repo_root}/infra/.provider-mirror"
readonly provider="registry.opentofu.org/matabar/github"

# Print a lock file without the provider's block.
# Globals: provider
# Arguments: the lock file path
# Outputs: the remaining lock file on stdout
drop_entry() {
  awk -v open="provider \"${provider}\" {" '
    $0 == open { skip = 1; next }
    skip && $0 == "}" { skip = 0; drop_blank = 1; next }
    skip { next }
    drop_blank && $0 == "" { drop_blank = 0; next }
    { drop_blank = 0; print }
  ' "$1"
}

# Drop the old entry, lock the provider again, restore the file on failure.
# Globals: module_dir, lock_file, mirror, provider
# Arguments: none
# Outputs: tofu's output; fails if locking fails
main() {
  local backup=""
  if [[ "$#" -ne 0 ]]; then
    echo "provider-lock: takes no arguments" >&2
    return 1
  fi
  if [[ -f "${lock_file}" ]]; then
    backup="$(mktemp)"
    cp "${lock_file}" "${backup}"
    drop_entry "${backup}" > "${lock_file}"
  fi
  cd "${module_dir}"
  if ! tofu providers lock -fs-mirror="${mirror}" \
    -platform=linux_amd64 -platform=darwin_arm64 "${provider}"; then
    if [[ -n "${backup}" ]]; then
      mv "${backup}" "${lock_file}"
    fi
    echo "provider-lock: locking failed; ${lock_file#"${repo_root}/"} is unchanged" >&2
    return 1
  fi
  if [[ -n "${backup}" ]]; then
    rm -f -- "${backup}"
  fi
}

main "$@"
