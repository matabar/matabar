include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

# Bootstrap-tier: the project must exist before the GCS state bucket, so this
# unit keeps its state local rather than in the (not-yet-existing) bucket.
# Apply it on a machine with user Application Default Credentials. CI does not
# apply this unit.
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

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/project"

  # The local state lives only on the owner's machine: copy it to
  # bootstrap-backup/ after every apply, destroy or import, also when the
  # command failed part-way. Bucket versioning keeps the history. Uses the
  # owner's gcloud CLI login (the unit never runs in CI). Not on "state": that
  # would also fire on read-only state list/show and churn versions.
  after_hook "backup_state" {
    commands     = ["apply", "destroy", "import"]
    execute      = ["gcloud", "storage", "cp", "--project=${local.env.project_id}", "${get_terragrunt_dir()}/terraform.tfstate", "gs://${local.env.state_bucket}/bootstrap-backup/projects/matabar-prod/project/terraform.tfstate"]
    run_on_error = true
  }
}

inputs = {
  name            = local.env.project_name
  project_id      = local.env.project_id
  billing_account = local.env.billing_account
  org_id          = local.env.org_id
  folder_id       = local.env.folder_id
  # Every enabled API is listed in env.hcl, shared with the drift check in
  # project-checks (#100). The module's own default bootstrap list is the same
  # three APIs as project_bootstrap_services.
  bootstrap_services = local.env.project_bootstrap_services
  enabled_services   = local.env.project_services

  # Firebase was added to the project by initializeAuth (#67); adopted below.
  firebase_enabled = true

  # The default Compute Engine account was deleted with gcloud (#95); keep it
  # deleted in code (#100).
  delete_default_service_accounts = true

  # Monthly billing budget with threshold alerts (#491), set in env.hcl.
  budget = local.env.budget
}

# Adopt what exists already (#100): the dependency APIs (with the three
# Firebase client APIs of #425) and Firebase on the project. After the first
# apply these are no-ops.
generate "imports" {
  path      = "imports.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    import {
      for_each = toset([
        "servicemanagement.googleapis.com",
        "storage-api.googleapis.com",
        "storage-component.googleapis.com",
        "fcmregistrations.googleapis.com",
        "firebaseappdistribution.googleapis.com",
        "firebaseinstallations.googleapis.com",
      ])
      to = google_project_service.services[each.key]
      id = "${local.env.project_id}/$${each.key}"
    }

    import {
      to = google_firebase_project.this[0]
      id = "projects/${local.env.project_id}"
    }
  EOF
}
