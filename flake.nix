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
            ];
          };
        });
    };
}
