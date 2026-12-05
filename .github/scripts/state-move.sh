#!/usr/bin/env bash
# Move the OpenTofu state to the europe-west4 layout for the owner, once
# (`nx run infra:state-move`, #253). It runs on the owner's machine, with the
# owner's gcloud login, on a checkout of the switch's code (the units already
# under europe-west4/), before that pull request merges:
#
# 1. Copies every state object under live/ from the old bucket to the new one,
#    at its new key (a unit's key is its path, so europe-west3/ becomes
#    europe-west4/; the other keys stay). It refuses to run while a lock is
#    held, never overwrites a state with another lineage or a newer serial,
#    and replaces only an empty seed (written by a pull request plan) or an
#    older serial of the same state.
# 2. Moves the local state of the bootstrap units that moved (project and
#    github-wif) to their new directories and backs it up to bootstrap-backup/
#    in the new bucket, under the key the units' own backup hooks use.
# 3. Checks each copy: same bytes, lineage and serial as the source.
#
# Running it again is safe: what is already in place is checked and skipped.
# The old bucket is left as it is; the pull request that retires it deletes it.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

# Every gcloud call names the project literally (AGENTS.md, "Things agents get
# wrong"): matabar-online-prod.
readonly old_bucket="matabar-prod-tfstate"
readonly new_bucket="matabar-online-prod-tfstate"
readonly old_dir="live/prod/gcp/europe-west3/"
readonly new_dir="live/prod/gcp/europe-west4/"
# Bootstrap units with local state that move, relative to the region
# directory. Each one's backup key is bootstrap-backup/<path>/terraform.tfstate.
readonly local_units=(
  projects/matabar-prod/project
  bootstrap/github-wif
)

# Print "<lineage> <serial> <resource count>" of a state file; an empty file
# (a seed) prints "none 0 0".
# Arguments: the state file
# Outputs: the three fields on stdout
state_info() {
  STATE_FILE="$1" bun -e '
    const text = require("node:fs").readFileSync(process.env.STATE_FILE, "utf8");
    if (text.trim() === "") {
      console.log("none 0 0");
    } else {
      const s = JSON.parse(text);
      console.log([s.lineage ?? "none", s.serial ?? 0, (s.resources ?? []).length].join(" "));
    }
  '
}

# Copy one state object to its new key, or check the copy that is there.
# Globals: work
# Arguments: source URL, destination URL
# Outputs: one line per object on stdout; exits on a conflict
copy_object() {
  local src="$1" dst="$2"
  local src_info dst_info generation
  local -a src_fields dst_fields
  gcloud storage cp --project=matabar-online-prod "${src}" "${work}/src" --quiet
  src_info="$(state_info "${work}/src")"
  read -r -a src_fields <<< "${src_info}"
  rm -f "${work}/dst"
  if gcloud storage cp --project=matabar-online-prod "${dst}" "${work}/dst" --quiet 2> /dev/null; then
    if cmp -s "${work}/src" "${work}/dst"; then
      echo "ok (already copied)  ${dst}  lineage ${src_fields[0]} serial ${src_fields[1]}"
      return
    fi
    dst_info="$(state_info "${work}/dst")"
    read -r -a dst_fields <<< "${dst_info}"
    if [[ "${dst_fields[2]}" != 0 ]] \
      && { [[ "${dst_fields[0]}" != "${src_fields[0]}" ]] || ((dst_fields[1] > src_fields[1])); }; then
      echo "conflict: ${dst} holds another state (lineage ${dst_fields[0]} serial ${dst_fields[1]}," >&2
      echo "  source lineage ${src_fields[0]} serial ${src_fields[1]}). Nothing was overwritten." >&2
      exit 1
    fi
    generation="$(gcloud storage objects describe --project=matabar-online-prod "${dst}" --format='value(generation)')"
    gcloud storage cp --project=matabar-online-prod --if-generation-match="${generation}" "${src}" "${dst}" --quiet
  else
    gcloud storage cp --project=matabar-online-prod --if-generation-match=0 "${src}" "${dst}" --quiet
  fi
  gcloud storage cp --project=matabar-online-prod "${dst}" "${work}/check" --quiet
  if ! cmp -s "${work}/src" "${work}/check"; then
    echo "check failed: ${dst} differs from ${src} after the copy." >&2
    exit 1
  fi
  echo "copied  ${dst}  lineage ${src_fields[0]} serial ${src_fields[1]}"
}

# Copy every state object under live/ to the new bucket.
# Globals: old_bucket, new_bucket, old_dir, new_dir
# Outputs: progress on stdout; exits on a held lock or a conflict
copy_remote() {
  local -a objects
  local listing obj key
  listing="$(gcloud storage ls --project=matabar-online-prod "gs://${old_bucket}/live/**")"
  mapfile -t objects <<< "${listing}"
  if [[ -z "${listing}" ]]; then
    echo "No state under gs://${old_bucket}/live/: nothing to copy." >&2
    exit 1
  fi
  for obj in "${objects[@]}"; do
    if [[ "${obj}" == *.tflock ]]; then
      echo "A lock is held (${obj}): an apply or plan is running. Run this again when it ends." >&2
      exit 1
    fi
  done
  for obj in "${objects[@]}"; do
    key="${obj#"gs://${old_bucket}/"}"
    if [[ "${key}" != *.tfstate ]]; then
      echo "skipped (not a state)  ${obj}"
      continue
    fi
    if [[ "${key}" == "${old_dir}"* ]]; then
      key="${new_dir}${key#"${old_dir}"}"
    fi
    copy_object "${obj}" "gs://${new_bucket}/${key}"
  done
}

# Move the local state of the bootstrap units that moved, and back it up.
# Globals: new_bucket, old_dir, new_dir, local_units, work
# Outputs: progress on stdout; exits when a state is missing or both exist
move_local() {
  local unit src dst info backup verb
  for unit in "${local_units[@]}"; do
    verb="ok (already moved)"
    src="${old_dir}${unit}/terraform.tfstate"
    dst="${new_dir}${unit}/terraform.tfstate"
    if [[ -f "${src}" ]] && [[ -f "${dst}" ]]; then
      if ! cmp -s "${src}" "${dst}"; then
        echo "Both ${src} and ${dst} exist and differ: check them by hand." >&2
        exit 1
      fi
      rm "${src}"
      verb="moved"
    elif [[ -f "${src}" ]]; then
      mv "${src}" "${dst}"
      verb="moved"
      if [[ -f "${src}.backup" ]] && [[ ! -e "${dst}.backup" ]]; then
        mv "${src}.backup" "${dst}.backup"
      fi
    elif [[ ! -f "${dst}" ]]; then
      echo "No local state for ${unit}: run this on the machine that applies the bootstrap units." >&2
      exit 1
    fi
    info="$(state_info "${dst}")"
    backup="gs://${new_bucket}/bootstrap-backup/${unit}/terraform.tfstate"
    gcloud storage cp --project=matabar-online-prod "${dst}" "${backup}" --quiet
    gcloud storage cp --project=matabar-online-prod "${backup}" "${work}/check" --quiet
    if ! cmp -s "${dst}" "${work}/check"; then
      echo "check failed: ${backup} differs from ${dst}." >&2
      exit 1
    fi
    echo "${verb}  ${dst}  lineage/serial/resources ${info}, backed up to ${backup}"
    # Only generated files (Terragrunt's cache, the copied provider lock) and
    # empty directories are left in the old place.
    rm -rf "${old_dir}${unit}/.terragrunt-cache" "${old_dir}${unit}/.terraform.lock.hcl"
  done
  if [[ -d "${old_dir}projects" ]]; then
    find "${old_dir}projects" -depth -type d -empty -delete
  fi
  if [[ -d "${old_dir}bootstrap/github-wif" ]]; then
    find "${old_dir}bootstrap/github-wif" -depth -type d -empty -delete
  fi
}

# Globals: CI; sets work (the scratch directory, removed on exit)
main() {
  local repo_root
  if [[ -n "${CI:-}" ]] && [[ "${CI}" != false ]]; then
    echo "infra:state-move is for local use, with the owner's gcloud login." >&2
    exit 1
  fi
  repo_root="$(git rev-parse --show-toplevel)"
  cd "${repo_root}/infra"
  if [[ ! -f "${new_dir}bootstrap/github-wif/terragrunt.hcl" ]] \
    || [[ -f "${old_dir}bootstrap/github-wif/terragrunt.hcl" ]]; then
    echo "Check out the branch that moves the units to europe-west4 first." >&2
    exit 1
  fi
  work="$(mktemp -d)"
  readonly work
  trap 'rm -rf "${work}"' EXIT

  echo "==> Copy the remote state from gs://${old_bucket} to gs://${new_bucket}"
  copy_remote
  echo "==> Move the local bootstrap state"
  move_local
  echo "Done. The pull request's plan must now show no changes for every unit."
}

main "$@"
