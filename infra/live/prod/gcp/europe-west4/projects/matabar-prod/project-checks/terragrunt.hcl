include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

# Read-only checks of the project that CI plans (pull requests, Deploy and the
# daily drift plan) can see, for settings that live in bootstrap-tier units
# CI never plans (#100). It manages no resources.
terraform {
  source = "${get_repo_root()}/infra/modules/gcp/project-checks"
}

# Plans only, never apply. An apply would save the data sources, including the
# applying identity's access token (google_client_config and the request
# header), in remote state, which the plan identity can read: a pull-request
# plan could then act as the apply identity. With no resources there is nothing
# to apply anyway, and no state is ever written beyond the seeding init.
exclude {
  if      = true
  actions = ["apply"]
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
}

# Ordering only: the project unit enables the APIs, github-wif grants the plan
# identity serviceusage.services.list. Both are bootstrap-tier with local state;
# shared values come from env.hcl.
dependencies {
  paths = [
    "../project",
    "../../../bootstrap/github-wif",
  ]
}

inputs = {
  project_id        = local.env.project_id
  expected_services = concat(local.env.project_bootstrap_services, local.env.project_services)
}
