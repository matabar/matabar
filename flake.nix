{
  description = "matabar development shell";

  # Tool versions are whatever this nixpkgs revision ships; flake.lock pins it.
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      devShells = forAllSystems (system:
        let pkgs = nixpkgs.legacyPackages.${system}; in
        {
          default = pkgs.mkShellNoCC {
            packages = with pkgs; [
              bun
              opentofu
              terragrunt
              tflint
              trivy
              lychee
              shellcheck
              shfmt
              markdownlint-cli2
              # The CI glue scripts under .github/scripts.
              gh
              jq
              # Downloads the pinned provider zips (.github/scripts/provider-mirror.sh).
              curl
            ];
            # sharp's prebuilt Linux binaries (apps/home, lib/photos) link
            # libstdc++, which Nix's loader does not find on the host. Only the
            # Nx targets that load sharp put this on LD_LIBRARY_PATH, so host
            # programs started from the shell never load Nix's copy. macOS
            # needs nothing.
            MATABAR_SHARP_LIBRARY_PATH = pkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux
              (pkgs.lib.makeLibraryPath [ pkgs.stdenv.cc.cc.lib ]);
            # Marks this dev shell, so .github/scripts/dev-shell.sh (used by the
            # git and Claude Code hooks) knows it need not enter it again.
            MATABAR_DEV_SHELL = "1";
            # git reads these as one config entry (fetch.prune=true), so a plain
            # fetch or pull in the shell drops remote-tracking refs of branches
            # GitHub deleted after a merge. Nothing is written to a git config
            # file.
            GIT_CONFIG_COUNT = "1";
            GIT_CONFIG_KEY_0 = "fetch.prune";
            GIT_CONFIG_VALUE_0 = "true";
            # Repairs a stale core.hooksPath and installs the Lefthook hooks
            # when they are missing (.github/scripts/ensure-git-hooks.sh), then
            # deletes local branches whose upstream is gone
            # (.github/scripts/prune-gone-branches.sh); both warn instead of
            # failing, so entering the shell never breaks.
            shellHook = ''
              if root="$(git rev-parse --show-toplevel 2>/dev/null)" \
                && [ -x "$root/.github/scripts/ensure-git-hooks.sh" ]; then
                "$root/.github/scripts/ensure-git-hooks.sh" || true
              fi
              # Deletes local branches whose upstream GitHub deleted (merged
              # or abandoned pull requests); quiet when there are none.
              if root="$(git rev-parse --show-toplevel 2>/dev/null)" \
                && [ -x "$root/.github/scripts/prune-gone-branches.sh" ]; then
                "$root/.github/scripts/prune-gone-branches.sh" || true
              fi
            '';
          };
        });
    };
}
