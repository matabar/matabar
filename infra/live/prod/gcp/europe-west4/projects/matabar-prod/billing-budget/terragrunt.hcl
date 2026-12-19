include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/billing-budget"
}

locals {
  env    = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
  region = read_terragrunt_config(find_in_parent_folders("region.hcl")).locals.region
}

# Ordering only: the project unit enables billingbudgets.googleapis.com, and
# github-wif grants the plan and apply identities their roles on the billing
# account (#494). Both are bootstrap-tier with local state; shared values come
# from env.hcl.
dependencies {
  paths = [
    "../project",
    "../../../bootstrap/github-wif",
  ]
}

inputs = {
  gcp_region      = local.region
  billing_account = local.env.billing_account
  project_number  = local.env.project_number
  display_name    = "${local.env.project_id} monthly"

  # In the billing account's own currency (#491). Alerts at 50%, 90% and 100%
  # of actual spend and 100% of forecast spend are the module's defaults.
  monthly_amount = 10
}
