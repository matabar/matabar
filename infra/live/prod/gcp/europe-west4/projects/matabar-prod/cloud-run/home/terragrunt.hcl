include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/cloud-run-service"
}

locals {
  env    = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
  region = read_terragrunt_config(find_in_parent_folders("region.hcl")).locals.region
}

# Ordering only: the project and the runtime service account (github-wif) are
# bootstrap-tier with local state, and the repository comes first so the first
# deploy has somewhere to push.
dependencies {
  paths = [
    "../../project",
    "../../../../bootstrap/github-wif",
    "../../artifact-registry",
  ]
}

inputs = {
  gcp_region            = local.region
  project_id            = local.env.project_id
  location              = local.region
  name                  = "home"
  service_account_email = local.env.home_runtime_service_account
  labels = {
    environment = local.env.environment
    managed_by  = "terragrunt"
  }

  # The profile photo pipeline peaks at about 245 MiB on a 25-megapixel input,
  # on top of the server and the Firestore client (docs/apps/home.md, "Profile
  # photos"); 512 Mi would leave too little.
  memory = "1Gi"

  # The website is public: unauthenticated invocations are intended.
  public = true

  # The deploy identity creates revisions of this service only.
  developer_members = ["serviceAccount:${local.env.home_deploy_service_account}"]
}
