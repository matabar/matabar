include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/cloud-run-domain-mapping"
}

locals {
  env    = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
  region = read_terragrunt_config(find_in_parent_folders("region.hcl")).locals.region
}

# Ordering only: the service must exist. The mapping answers nothing useful
# until the DNS unit points the name at Google (phase 2 of #64, cutover PR).
dependencies {
  paths = [
    "../home",
  ]
}

inputs = {
  gcp_region   = local.region
  project_id   = local.env.project_id
  location     = local.region
  domain       = "www.${local.env.domain}"
  service_name = "home"
}
