include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

# The state bucket (env.hcl state_bucket), in europe-west4 with everything
# else (#253). It replaced europe-west3/bootstrap/tfstate. Bootstrap-tier: this
# unit creates the bucket that backs remote state, so it keeps its own state
# local. Apply it with user credentials after the project unit; CI does not
# apply it.
exclude {
  if      = get_env("CI", "false") == "true"
  actions = ["plan", "apply"]
}
remote_state {
  backend = "local"
  config = {
    path = "${get_terragrunt_dir()}/terraform.tfstate"
  }
  generate = {
    path      = "backend.tf"
    if_exists = "overwrite_terragrunt"
  }
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/storage-bucket"

  # The local state lives only on the owner's machine: copy it to
  # bootstrap-backup/ after every apply, destroy or import, also when the
  # command failed part-way. Bucket versioning keeps the history. Uses the
  # owner's gcloud CLI login (the unit never runs in CI). Not on "state": that
  # would also fire on read-only state list/show and churn versions.
  after_hook "backup_state" {
    commands     = ["apply", "destroy", "import"]
    execute      = ["gcloud", "storage", "cp", "--project=${local.env.project_id}", "${get_terragrunt_dir()}/terraform.tfstate", "gs://${local.env.state_bucket}/bootstrap-backup/bootstrap/tfstate/terraform.tfstate"]
    run_on_error = true
  }
}

locals {
  env         = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
  region_vars = read_terragrunt_config(find_in_parent_folders("region.hcl"))
}

# Ordering only. The project unit keeps local state, so its outputs are not
# readable in CI or on a fresh clone. The project id comes from env.hcl.
dependencies {
  paths = ["../../projects/matabar-prod/project"]
}

inputs = {
  gcp_region = local.region_vars.locals.region
  name       = local.env.state_bucket
  project_id = local.env.project_id
  location   = local.region_vars.locals.region
  # Old versions of deleted objects (removed units) and of lock files are
  # never pruned by the count rule; expire them after 90 days (#95).
  noncurrent_version_retention_days = 90
}
