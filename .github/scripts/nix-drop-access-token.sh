#!/usr/bin/env bash
# cachix/install-nix-action always writes the job's GITHUB_TOKEN into
# /etc/nix/nix.conf as an access token (it has no switch to turn that off).
# The dev shell is realised by then, so nothing needs it: remove the line, so
# no later step (above all the credentialed `nx run` step in terragrunt-run.yml)
# can read a token from the Nix configuration (AGENTS.md, "Nx in credentialed
# jobs", rule 6).
set -euo pipefail

conf=/etc/nix/nix.conf
[ -f "$conf" ] || exit 0
sudo sed -i '/^[[:space:]]*access-tokens[[:space:]]*=/d' "$conf"
if grep -q 'access-tokens' "$conf"; then
  echo "nix-drop-access-token: an access token is still in $conf" >&2
  exit 1
fi
