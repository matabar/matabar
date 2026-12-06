include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/firestore"
}

locals {
  env    = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
  region = read_terragrunt_config(find_in_parent_folders("region.hcl")).locals.region
}

# Ordering only: the project unit enables firestore and firebaserules, and
# github-wif grants the plan reads, the apply role and the runtime's
# conditional datastore.user. Both are bootstrap-tier with local state; shared
# values come from env.hcl.
dependencies {
  paths = [
    "../project",
    "../../../bootstrap/github-wif",
  ]
}

inputs = {
  gcp_region  = local.region
  project_id  = local.env.project_id
  location_id = local.region

  # Must match firestore_database_id in github-wif (the runtime grant's
  # condition names it).
  database_id = "(default)"

  # Accounts (#298): the marker of a finished account deletion gets expireAt,
  # and Firestore removes it if the app's own delete failed.
  ttl_fields = [
    { collection = "profiles", field = "expireAt" },
  ]
}
