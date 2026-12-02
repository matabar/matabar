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
  enabled_services = [
    "storage.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
    "dns.googleapis.com",
    "run.googleapis.com",
    "artifactregistry.googleapis.com",
    # Sign-in (#67): Identity Platform, the OAuth client secret, and the
    # browser API key the sign-in page uses.
    "identitytoolkit.googleapis.com",
    "secretmanager.googleapis.com",
    "apikeys.googleapis.com",
    # Platform APIs that were turned on outside this unit (#95). Listing them
    # keeps a cleanup from disabling them. Cloud Run needs logging and
    # telemetry; monitoring holds its metrics.
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "telemetry.googleapis.com",
    # Sign-in: token refresh, Firebase on the project, and the Firebase
    # Hosting site that serves /__/auth/* (apps/home proxies it).
    "securetoken.googleapis.com",
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    # Domain verification for the Cloud Run domain mappings.
    "siteverification.googleapis.com",
    # Turned on by Google and Firebase as dependencies of the APIs above
    # (#95 says to leave them on). Adopted by the imports below (#100), so
    # code equals the live set.
    "servicemanagement.googleapis.com",
    "storage-api.googleapis.com",
    "storage-component.googleapis.com",
  ]

  # Firebase was added to the project by initializeAuth (#67); adopted below.
  firebase_enabled = true
}

# Adopt what exists already (#100): the three dependency APIs and Firebase on
# the project. After the first apply these are no-ops.
generate "imports" {
  path      = "imports.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    import {
      for_each = toset([
        "servicemanagement.googleapis.com",
        "storage-api.googleapis.com",
        "storage-component.googleapis.com",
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
