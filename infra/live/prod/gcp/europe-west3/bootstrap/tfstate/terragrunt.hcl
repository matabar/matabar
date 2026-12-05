include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

# The europe-west3 bucket that held the state until it moved to europe-west4
# (#253). No unit reads or writes state here any more, and CI has no grants on
# it. This unit is being retired: the owner applies it once (force_destroy),
# then destroys it, which first copies the bucket's objects into the state
# bucket (docs/infrastructure/state-backend.md, "Retiring the old bucket"). A
# later pull request deletes this unit and the europe-west3 tree. It is not in
# infra:bootstrap-apply, so no routine apply recreates the bucket. Bootstrap-
# tier: local state, run by the owner with user credentials; never in CI.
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
  # copy goes to the state bucket (this bucket is about to go) under
  # bootstrap-backup/retired/, so it never overwrites the backup of the new
  # state bucket unit, whose key would otherwise be the same.
  after_hook "backup_state" {
    commands     = ["apply", "destroy", "import"]
    execute      = ["gcloud", "storage", "cp", "--project=${local.env.project_id}", "${get_terragrunt_dir()}/terraform.tfstate", "gs://${local.env.state_bucket}/bootstrap-backup/retired/europe-west3/bootstrap/tfstate/terraform.tfstate"]
    run_on_error = true
  }

  # Final backup before the bucket goes: copy every live object (the old state
  # keys under live/ and its bootstrap-backup/) into the state bucket under
  # retired/matabar-prod-tfstate/, outside live/ so CI never treats it as
  # state. Runs before OpenTofu; a failed copy stops the destroy. rsync makes a
  # rerun cheap and safe. Noncurrent versions are not copied.
  before_hook "final_backup" {
    commands = ["destroy"]
    execute  = ["gcloud", "storage", "rsync", "--recursive", "--project=${local.env.project_id}", "gs://${local.env.old_state_bucket}", "gs://${local.env.state_bucket}/retired/${local.env.old_state_bucket}"]
  }
}

# The module keeps prevent_destroy on every state bucket. This override file
# lifts it for this one unit, so the retiring bucket can be destroyed in code
# while the module, and the new state bucket, keep it.
generate "retire" {
  path      = "retire_override.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    resource "google_storage_bucket" "bucket" {
      lifecycle {
        prevent_destroy = false
      }
    }
  EOF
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
  # The bucket still holds the old state objects and their versions. The
  # provider reads force_destroy from state on destroy, so an apply must set
  # it before the destroy can delete the bucket with its objects.
  force_destroy = true
}
