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
    # keys are environment secrets, see docs/infrastructure/outside-code.md "GitHub Apps"). New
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
# Terraform variable, so it is not stored in state or in a plan. The restapi
# provider reads the same token from REST_API_BEARER, set below for OpenTofu
# only, and talks to the GitHub REST API alone. It manages nothing any more: it
# stays until the removed block of its restapi_object (#222) is applied, then
# #470 removes it with REST_API_BEARER.
generate "github_provider" {
  path      = "provider.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    provider "github" {
      owner = "${local.env.github_owner}"
    }

    provider "restapi" {
      uri                  = "https://api.github.com"
      write_returns_object = false
      headers = {
        "Accept"               = "application/vnd.github+json"
        "X-GitHub-Api-Version" = "2022-11-28"
      }
    }
  EOF
}

# The GitHub provider is the fork's release (matabar/github), installed only
# from the filesystem mirror that `infra:provider-mirror` fills and checks
# against infra/provider-mirror.sha256; every other provider comes from its
# registry as before. The module's .terraform.lock.hcl holds the fork's h1:
# hashes, so init refuses any other zip. No dev_overrides: they skip the lock
# file. OpenTofu reads this file through TF_CLI_CONFIG_FILE, set below for the
# commands that install providers. The mirror directory comes from
# PROVIDER_MIRROR_DIR when it is set: a Git-filtered run executes the unit in a
# temporary worktree of HEAD, where get_repo_root() has no mirror, so
# terragrunt-ci.sh sets it to the checkout's mirror (#462).
generate "cli_config" {
  path      = "provider-installation.tfrc"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    provider_installation {
      filesystem_mirror {
        path    = "${get_env("PROVIDER_MIRROR_DIR", "${get_repo_root()}/infra/.provider-mirror")}"
        include = ["registry.opentofu.org/matabar/github"]
      }
      direct {
        exclude = ["registry.opentofu.org/matabar/github"]
      }
    }
  EOF
}

# The provider needs a token for plan and apply. CI sets GITHUB_TOKEN to a
# token of the plan or apply GitHub App. Plans outside the github-plan
# environment (pull requests, branch pushes) get no key: it is empty and the
# unit is left out of the plan. An apply without its key fails at the token
# step. `init -backend=false` and `validate` need no token, so they are not
# excluded: the PR checks' `infra:validate` covers the module, its providers
# and its lock file without credentials (#233). Single-unit runs are not
# blocked, so a local `terragrunt plan` without a token still fails loudly
# instead of skipping.
exclude {
  if      = get_env("GITHUB_TOKEN", "") == ""
  actions = ["plan", "apply"]
}

terraform {
  source = "${get_repo_root()}/infra/modules/github/repos"

  extra_arguments "provider_installation" {
    commands = ["init", "providers"]
    env_vars = {
      TF_CLI_CONFIG_FILE = "${get_working_dir()}/provider-installation.tfrc"
    }
  }

  extra_arguments "restapi_token" {
    commands = get_terraform_commands_that_need_vars()
    env_vars = {
      REST_API_BEARER = get_env("GITHUB_TOKEN", "")
    }
  }
}

# Ordering only. Bootstrap units keep local state, so their outputs are not
# readable in CI or on a fresh clone. Shared values come from env.hcl.
dependencies {
  paths = [
    "../../gcp/europe-west4/bootstrap/tfstate",
  ]
}

inputs = {
  repository_name        = local.repository_name
  repository_description = "Monorepo: GCP foundation, DNS, GitHub config and the matabar.online site"
  homepage_domain        = local.env.domain
  required_checks        = ["ci"]
  actions_variables      = local.actions_variables

  # .github/dependabot.yml applies ci, dependencies, home and infra; Dependabot
  # cannot label a pull request with a label that does not exist.
  issue_labels = {
    ci           = { color = "ededed", description = "CI and workflows" }
    dependencies = { color = "0366d6", description = "Dependency updates" }
    home         = { color = "0e8a16", description = "apps/home" }
    infra        = { color = "5319e7", description = "Infrastructure (OpenTofu/Terragrunt)" }
  }
}
