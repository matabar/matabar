include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

# The europe-west3 bucket that held the state until it moved to europe-west4
# (#253). No unit reads or writes state here any more; the pull request that
# retires it deletes this unit and the bucket. Bootstrap-tier: local state,
# applied by the owner with user credentials after the project unit; CI does
# not apply this unit.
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
  # would also fire on read-only state list/show and churn versions. The
  # backup stays in this bucket, so it never overwrites the new state bucket
  # unit's backup, which has the same key.
  after_hook "backup_state" {
    commands     = ["apply", "destroy", "import"]
    execute      = ["gcloud", "storage", "cp", "--project=${local.env.project_id}", "${get_terragrunt_dir()}/terraform.tfstate", "gs://${local.env.old_state_bucket}/bootstrap-backup/bootstrap/tfstate/terraform.tfstate"]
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
  paths = ["../../../europe-west4/projects/matabar-prod/project"]
}

inputs = {
  # Explicit, since the provider's default region is europe-west4.
  gcp_region = local.region_vars.locals.region
  name       = local.env.old_state_bucket
  project_id = local.env.project_id
  location   = local.region_vars.locals.region
  # Old versions of deleted objects (removed units) and of lock files are
  # never pruned by the count rule; expire them after 90 days (#95).
  noncurrent_version_retention_days = 90
}
