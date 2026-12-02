include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/artifact-registry"
}

locals {
  env    = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
  region = read_terragrunt_config(find_in_parent_folders("region.hcl")).locals.region
}

# Ordering only. The project unit has local state, so its outputs are not
# readable in CI. Shared values come from env.hcl.
dependencies {
  paths = [
    "../../../../europe-west3/projects/matabar-prod/project",
  ]
}

inputs = {
  gcp_region    = local.region
  project_id    = local.env.project_id
  location      = local.region
  repository_id = "home"
  description   = "Container images of the home app"
  labels = {
    environment = local.env.environment
    managed_by  = "terragrunt"
  }

  # The deploy identity pushes images from the deploy workflow.
  writer_members = ["serviceAccount:${local.env.home_deploy_service_account}"]
}
