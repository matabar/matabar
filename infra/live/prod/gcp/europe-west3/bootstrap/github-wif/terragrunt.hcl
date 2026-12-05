include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

# Bootstrap-tier and local-first. The CI service accounts cannot create
# themselves, and CI must not be able to rewrite its own trust policy.
# Apply this unit once with user credentials. State stays on this machine.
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

# run --all in GitHub Actions skips plan and apply here. A human can still
# run terragrunt apply from this directory.
exclude {
  if      = get_env("CI", "false") == "true"
  actions = ["plan", "apply"]
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/github-wif"

  # The local state lives only on the owner's machine: copy it to
  # bootstrap-backup/ after every apply, destroy or import, also when the
  # command failed part-way. Bucket versioning keeps the history. Uses the
  # owner's gcloud CLI login (the unit never runs in CI). Not on "state": that
  # would also fire on read-only state list/show and churn versions.
  after_hook "backup_state" {
    commands     = ["apply", "destroy", "import"]
    execute      = ["gcloud", "storage", "cp", "--project=${local.env.project_id}", "${get_terragrunt_dir()}/terraform.tfstate", "gs://${local.env.state_bucket}/bootstrap-backup/bootstrap/github-wif/terraform.tfstate"]
    run_on_error = true
  }
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
}

# Ordering only. Bootstrap units keep local state, so their outputs are not
# readable in CI or on a fresh clone. Shared values come from env.hcl.
dependencies {
  paths = [
    "../../projects/matabar-prod/project",
    "../tfstate",
    "../../../europe-west4/bootstrap/tfstate",
  ]
}

# The bucket grants became one per state bucket (#253). These moves keep the
# existing grants on the old bucket instead of replacing them; the pull
# request that deletes the old bucket removes them. The old bucket's name is
# written out, not read from env.hcl state_bucket, because the switch changes
# state_bucket to the new bucket.
generate "moved" {
  path      = "moved.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    %{for name in ["plan_state", "plan_state_seed", "plan_state_unlock", "plan_bucket", "apply_state", "apply_bucket"]~}
    moved {
      from = google_storage_bucket_iam_member.${name}
      to   = google_storage_bucket_iam_member.${name}["matabar-prod-tfstate"]
    }
    %{endfor~}
  EOF
}

inputs = {
  project_id = local.env.project_id
  # Both buckets while the state moves to europe-west4 (#253).
  state_buckets     = [local.env.state_bucket, local.env.next_state_bucket]
  github_repository = "matabar/matabar"
  github_owner      = "matabar"

  plan_project_roles = [
    "roles/browser",
    "roles/dns.reader",
    # Read access for plans of the europe-west4 units; the module adds a
    # custom role for what these two lack (domain mappings, repository IAM).
    "roles/run.viewer",
    "roles/artifactregistry.reader",
    # identity-platform unit (#67): secret metadata and IAM policy, and the
    # browser API key. Reading the Identity Platform configuration (with the
    # provider's client secret) comes from the planRunReader custom role;
    # reading the secret payload is granted on that one secret by the unit.
    "roles/secretmanager.viewer",
    "roles/serviceusage.apiKeysViewer",
  ]
  apply_project_roles = [
    "roles/browser",
    "roles/dns.admin",
    # europe-west4 units: Artifact Registry and Cloud Run. Domain mappings come
    # from the custom role in the module; acting as the runtime service account
    # is granted on that one account in the module. No service-account admin
    # role: CI must not be able to change its own or another identity's trust.
    "roles/artifactregistry.admin",
    "roles/run.admin",
    # identity-platform unit (#67): the browser API key. The Identity Platform
    # configuration and the secret container come from custom roles in the
    # module (no access to users, no writing secret values).
    "roles/serviceusage.apiKeysAdmin",
  ]

  # Created by Firebase (#100), deleted (#95 3.1); its roles stay removed.
  firebase_admin_sdk_service_account_id = "firebase-adminsdk-fbsvc"
}
