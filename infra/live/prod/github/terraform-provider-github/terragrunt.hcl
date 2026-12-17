include "root" {
  path = find_in_parent_folders("root.hcl")
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
}

# The owner's fork of the GitHub provider (#399), which carries
# github_repository_private_vulnerability_reporting until a release of
# integrations/github ships it (#222; #403 goes back to upstream).
#
# Token comes from GITHUB_TOKEN in the environment: the owner's
# `gh auth token`. A GitHub App installation token cannot create a repository
# under a personal account, and both Apps are installed on matabar/matabar
# only, so this unit is applied locally by the owner (infra:tg, through the
# approval gate) and never by CI. The token is not a Terraform variable, so
# it is not stored in state or in a plan.
generate "github_provider" {
  path      = "provider.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    provider "github" {
      owner = "${local.env.github_owner}"
    }
  EOF
}

# run --all in GitHub Actions skips plan and apply here, so neither a pull
# request plan, Deploy nor the drift plan touches the fork. `init
# -backend=false` and `validate` need no token, so infra:validate still
# covers the unit on every pull request. The owner runs it with infra:tg from
# the repository root, --working-dir relative to infra/ (commands in
# docs/infrastructure/github-repositories.md, "The provider fork").
exclude {
  if      = get_env("CI", "false") == "true"
  actions = ["plan", "apply"]
}

terraform {
  source = "${get_repo_root()}/infra/modules/github/fork"
}

# Ordering only: the state bucket must exist. Shared values come from env.hcl.
dependencies {
  paths = [
    "../../gcp/europe-west4/bootstrap/tfstate",
  ]
}

inputs = {
  source_owner = "integrations"
  source_repo  = "terraform-provider-github"
  description  = "Fork of integrations/terraform-provider-github for matabar/matabar, until a release ships private vulnerability reporting"

  # Check is the aggregate job of the fork's CI workflow: it needs
  # Continuous Integration, Documentation and Strict linting of new code, runs
  # with if: always() on every pull request, and fails when any of them failed
  # or was cancelled. Requiring the three jobs by name too would add nothing,
  # and Strict linting of new code is skipped outside pull requests (#486).
  required_checks = ["Check"]
}
