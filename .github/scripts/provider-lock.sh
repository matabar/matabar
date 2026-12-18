#!/usr/bin/env bash
# Record the mirrored fork provider's hashes in the GitHub repos module's
# committed `.terraform.lock.hcl` (`infra:provider-lock`, after
# `infra:provider-mirror`). `tofu providers lock` refuses to move a locked
# version to a new constraint, so the script first drops the provider's old
# entry from the lock (other providers' entries stay) and then locks it again
# from the filesystem mirror for both pinned platforms; a bump needs no manual
# delete (#489). If anything fails before locking succeeds, or the script is
# interrupted, the lock file is restored as it was. Takes no arguments.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

repo_root="$(git rev-parse --show-toplevel)"
readonly repo_root
readonly module_dir="${repo_root}/infra/modules/github/repos"
readonly lock_file="${module_dir}/.terraform.lock.hcl"
readonly mirror="${repo_root}/infra/.provider-mirror"
readonly provider="registry.opentofu.org/matabar/github"
# The saved copy of the lock file while it is rewritten; empty otherwise.
backup=""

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

# Put the saved lock file back and remove the saved copy (EXIT trap while the
# lock is being rewritten).
# Globals: backup, lock_file, repo_root
# Arguments: none
# Outputs: a note on stderr
restore() {
  cp "${backup}" "${lock_file}"
  rm -f -- "${backup}"
  echo "provider-lock: locking failed; ${lock_file#"${repo_root}/"} is unchanged" >&2
}

# Drop the old entry, lock the provider again, restore the file on any failure
# or interruption until locking has succeeded.
# Globals: module_dir, lock_file, mirror, provider, backup
# Arguments: none
# Outputs: tofu's output; fails if locking fails
main() {
  if [[ "$#" -ne 0 ]]; then
    echo "provider-lock: takes no arguments" >&2
    return 1
  fi
  if [[ -f "${lock_file}" ]]; then
    backup="$(mktemp)"
    cp "${lock_file}" "${backup}"
    trap restore EXIT
    drop_entry "${backup}" > "${lock_file}"
  fi
  cd "${module_dir}"
  tofu providers lock -fs-mirror="${mirror}" \
    -platform=linux_amd64 -platform=darwin_arm64 "${provider}"
  if [[ -n "${backup}" ]]; then
    trap - EXIT
    rm -f -- "${backup}"
  fi
}

main "$@"
