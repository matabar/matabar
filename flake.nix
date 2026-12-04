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
            ];
            # Marks this dev shell, so .github/scripts/dev-shell.sh (used by the
            # git and Claude Code hooks) knows it need not enter it again.
            MATABAR_DEV_SHELL = "1";
          };
        });
    };
}
