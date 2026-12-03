include "root" {
  path = find_in_parent_folders("root.hcl")
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
}

# Token comes from GITHUB_TOKEN in the environment (in CI a GitHub App
# installation token; locally the owner's `gh auth token`). It is not a
# Terraform variable, so it is not stored in state.
generate "github_provider" {
  path      = "provider.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    provider "github" {
      owner = "${local.env.github_owner}"
    }
  EOF
}

# The provider needs a token. CI sets GITHUB_TOKEN to a token of the plan or
# apply GitHub App. In a plan without the plan App's key (Dependabot pull
# requests get no Actions secrets) it is empty and the unit is left out of the
# run; an apply without its key fails at the token step. Single-unit
# runs are not blocked, so a local `terragrunt plan` without a token still
# fails loudly instead of skipping.
exclude {
  if      = get_env("GITHUB_TOKEN", "") == ""
  actions = ["all"]
}

terraform {
  source = "${get_repo_root()}/infra/modules/github/repos"
}

# Ordering only. Bootstrap units keep local state, so their outputs are not
# readable in CI or on a fresh clone. Shared values come from env.hcl.
dependencies {
  paths = [
    "../../gcp/europe-west3/bootstrap/tfstate",
  ]
}

inputs = {
  repository_name        = "matabar"
  repository_description = "Monorepo: GCP foundation, DNS, GitHub config and the matabar.online site"
  homepage_domain        = local.env.domain
  reviewer_username      = local.env.github_owner
  required_checks        = ["ci"]
}
