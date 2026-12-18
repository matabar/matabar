locals {
  env_config   = read_terragrunt_config("${get_repo_root()}/infra/live/prod/env.hcl")
  state_bucket = local.env_config.locals.state_bucket
}

# Remote state in GCS for every unit that is not bootstrap-tier.
# The project and the state bucket override this back to a local backend:
# the bucket cannot store state until it exists.
remote_state {
  backend = "gcs"
  config = {
    bucket = local.state_bucket
    prefix = path_relative_to_include()
  }
  generate = {
    path      = "backend.tf"
    if_exists = "overwrite_terragrunt"
  }
}

# The committed lock of each module under infra/modules/ is the only lock.
# Terragrunt would copy it back to the unit directory after init, and on every
# later run copy that unit copy over the module's lock in the cache, so after a
# provider bump the copy pins the old versions and init fails (#489). The copy
# is off; infra:remove-unit-locks deletes copies left by earlier runs. Units
# merge this block with their own terraform block.
terraform {
  copy_terraform_lock_file = false
}
