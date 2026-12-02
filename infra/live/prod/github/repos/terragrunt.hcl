include "root" {
  path = find_in_parent_folders("root.hcl")
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals

  repository_name = "matabar"

  # CI's Workload Identity settings, built from env.hcl and the fixed ids in
  # the github-wif module (pool github-actions; providers github-plan,
  # github-apply, github-deploy). Never from github-wif outputs: that unit
  # keeps local state, which CI cannot read.
  wif_pool = "projects/${local.env.project_number}/locations/global/workloadIdentityPools/github-actions"
  actions_variables = {
    WIF_PLAN_PROVIDER          = "${local.wif_pool}/providers/github-plan"
    WIF_PLAN_SERVICE_ACCOUNT   = local.env.ci_plan_service_account
    WIF_APPLY_PROVIDER         = "${local.wif_pool}/providers/github-apply"
    WIF_APPLY_SERVICE_ACCOUNT  = "github-tf-apply@${local.env.project_id}.iam.gserviceaccount.com"
    WIF_DEPLOY_PROVIDER        = "${local.wif_pool}/providers/github-deploy"
    WIF_DEPLOY_SERVICE_ACCOUNT = local.env.home_deploy_service_account
    # Client IDs of the GitHub Apps that mint CI's GitHub token (public; the
    # keys are environment secrets, see infra/README.md "GitHub Apps"). New
    # Apps have new IDs: change them here before the local rebuild apply.
    GH_PLAN_APP_CLIENT_ID  = "Iv23lidllOAvQoph47kY"
    GH_APPLY_APP_CLIENT_ID = "Iv23lizEZOZ4imTFS0Np"
  }
}

# The variables were set with `gh variable set` before they were in code
# (#100). The imports adopt them; once they are in state they are no-ops. An
# import of a variable that does not exist fails, so a rebuild from nothing
# runs its first local apply with GITHUB_UNIT_SKIP_IMPORTS=true (README).
generate "imports" {
  path      = "imports.tf"
  if_exists = "overwrite_terragrunt"
  disable   = get_env("GITHUB_UNIT_SKIP_IMPORTS", "false") == "true"
  contents  = <<-EOF
    import {
      for_each = toset(${jsonencode(keys(local.actions_variables))})
      to       = github_actions_variable.this[each.key]
      id       = "${local.repository_name}:$${each.key}"
    }
  EOF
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
  repository_name        = local.repository_name
  repository_description = "Monorepo: GCP foundation, DNS, GitHub config and the matabar.online site"
  homepage_domain        = local.env.domain
  reviewer_username      = local.env.github_owner
  required_checks        = ["ci"]
  actions_variables      = local.actions_variables

  # .github/dependabot.yml applies ci, dependencies, home and infra; Dependabot
  # cannot label a pull request with a label that does not exist.
  issue_labels = {
    accessibility = { color = "f143ab", description = "Barrier affecting people with disabilities" }
    ci            = { color = "ededed", description = "CI and workflows" }
    dependencies  = { color = "0366d6", description = "Dependency updates" }
    home          = { color = "0e8a16", description = "apps/home" }
    infra         = { color = "5319e7", description = "Infrastructure (OpenTofu/Terragrunt)" }
  }
}
