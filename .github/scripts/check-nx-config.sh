#!/usr/bin/env bash
# Fail when nx.json could run extra code or reach a remote service. A plugin
# runs inside every Nx call, including the ones that hold cloud credentials;
# a custom task runner or Nx Cloud id adds a cache or service outside the
# repo. This check does not call Nx, because it guards Nx's own configuration.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly file="${1:-nx.json}"
bad=$(jq -r 'keys | map(select(IN("plugins", "tasksRunnerOptions", "nxCloudId", "nxCloudAccessToken", "nxCloudUrl", "nxCloudEncryptionKey", "extends", "cacheDirectory", "sync"))) | join(", ")' "${file}")
if [[ -n "${bad}" ]]; then
  echo "${file} must not set: ${bad} (see docs/infrastructure/plan-deploy-drift.md, Nx in credentialed jobs)." >&2
  exit 1
fi
echo "${file} sets no plugin, task runner, Nx Cloud, extends, cache directory or sync option."
