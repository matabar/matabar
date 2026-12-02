data "google_project" "this" {
  project_id = var.project_id
}

resource "google_service_account" "plan" {
  project      = var.project_id
  account_id   = var.plan_service_account_id
  display_name = "GitHub Actions Terraform plan"
  description  = "Read-only identity for pull-request plans. Cannot write GCP resources or state."
}

resource "google_service_account" "apply" {
  project      = var.project_id
  account_id   = var.apply_service_account_id
  display_name = "GitHub Actions Terraform apply"
  description  = "Identity for applies from the production GitHub environment on main."
}

resource "google_project_iam_member" "plan" {
  for_each = toset(var.plan_project_roles)

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.plan.email}"
}

resource "google_project_iam_member" "apply" {
  for_each = toset(var.apply_project_roles)

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.apply.email}"
}

# Plan refreshes state but does not lock it, so object view is enough.
resource "google_storage_bucket_iam_member" "plan_state" {
  bucket = var.state_bucket
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.plan.email}"
}

resource "google_storage_bucket_iam_member" "plan_bucket" {
  bucket = var.state_bucket
  role   = "roles/storage.legacyBucketReader"
  member = "serviceAccount:${google_service_account.plan.email}"
}

# Apply writes state and takes the GCS lock, which is an object write.
resource "google_storage_bucket_iam_member" "apply_state" {
  bucket = var.state_bucket
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_storage_bucket_iam_member" "apply_bucket" {
  bucket = var.state_bucket
  role   = "roles/storage.legacyBucketReader"
  member = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_iam_workload_identity_pool" "github" {
  project                   = var.project_id
  workload_identity_pool_id = var.pool_id
  display_name              = "GitHub Actions"
  description               = "OIDC pool for ${var.github_repository}. No JSON keys."
}

resource "google_iam_workload_identity_pool_provider" "plan" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = var.plan_provider_id
  display_name                       = "GitHub Actions plan"
  description                        = "Accepts tokens from this repository for read-only plans."

  # Do not map attribute.environment here. The apply service account is bound
  # to that attribute, and only the apply provider stamps it.
  attribute_mapping = {
    "google.subject"             = "assertion.sub"
    "attribute.repository"       = "assertion.repository"
    "attribute.repository_owner" = "assertion.repository_owner"
  }

  attribute_condition = "assertion.repository == \"${var.github_repository}\" && assertion.repository_owner == \"${var.github_owner}\""

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_iam_workload_identity_pool_provider" "apply" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = var.apply_provider_id
  display_name                       = "GitHub Actions apply"
  description                        = "Accepts tokens from main in the ${var.production_environment} environment."

  attribute_mapping = {
    "google.subject"             = "assertion.sub"
    "attribute.repository"       = "assertion.repository"
    "attribute.repository_owner" = "assertion.repository_owner"
    "attribute.ref"              = "assertion.ref"
    "attribute.environment"      = "assertion.environment"
  }

  attribute_condition = join(" && ", [
    "assertion.repository == \"${var.github_repository}\"",
    "assertion.repository_owner == \"${var.github_owner}\"",
    "assertion.ref == \"refs/heads/main\"",
    "assertion.environment == \"${var.production_environment}\"",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account_iam_member" "plan_wif" {
  service_account_id = google_service_account.plan.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/projects/${data.google_project.this.number}/locations/global/workloadIdentityPools/${google_iam_workload_identity_pool.github.workload_identity_pool_id}/attribute.repository/${var.github_repository}"
}

resource "google_service_account_iam_member" "apply_wif" {
  service_account_id = google_service_account.apply.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/projects/${data.google_project.this.number}/locations/global/workloadIdentityPools/${google_iam_workload_identity_pool.github.workload_identity_pool_id}/attribute.environment/${var.production_environment}"
}

# Cloud Run domain mappings are not covered by the predefined Cloud Run roles
# (the docs name Project > Editor). A custom role with only the mapping
# permissions keeps the apply identity narrow.
resource "google_project_iam_custom_role" "run_domain_mappings" {
  project     = var.project_id
  role_id     = "runDomainMappingsAdmin"
  title       = "Cloud Run domain mappings admin"
  description = "Create, update and delete Cloud Run domain mappings. Granted to the apply service account only."
  permissions = var.domain_mapping_permissions
}

resource "google_project_iam_member" "apply_domain_mappings" {
  project = var.project_id
  role    = google_project_iam_custom_role.run_domain_mappings.id
  member  = "serviceAccount:${google_service_account.apply.email}"
}

# Deploy identity: pushes the app image and deploys a revision. It never runs
# OpenTofu. It has no project roles here; the repository and service level
# grants (Artifact Registry writer, Cloud Run developer) are made by the units
# that create those resources; acting as the runtime service account is granted
# below.
resource "google_service_account" "deploy" {
  project      = var.project_id
  account_id   = var.deploy_service_account_id
  display_name = "GitHub Actions app deploy"
  description  = "Pushes the app image and deploys Cloud Run revisions from main. Cannot run OpenTofu or write state."
}

resource "google_iam_workload_identity_pool_provider" "deploy" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = var.deploy_provider_id
  display_name                       = "GitHub Actions deploy"
  description                        = "Accepts tokens from main of this repository, for the deploy workflow only."

  # Only this provider maps job_workflow_ref, and the deploy service account is
  # bound to it, so plan and apply tokens cannot impersonate it. It does not map
  # attribute.repository either: the plan service account is bound to that
  # attribute for the whole pool, and a deploy token must not match it.
  attribute_mapping = {
    "google.subject"             = "assertion.sub"
    "attribute.ref"              = "assertion.ref"
    "attribute.job_workflow_ref" = "assertion.job_workflow_ref"
  }

  attribute_condition = join(" && ", [
    "assertion.repository == \"${var.github_repository}\"",
    "assertion.repository_owner == \"${var.github_owner}\"",
    "assertion.ref == \"refs/heads/main\"",
    "assertion.job_workflow_ref == \"${var.github_repository}/${var.deploy_workflow}@refs/heads/main\"",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account_iam_member" "deploy_wif" {
  service_account_id = google_service_account.deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/projects/${data.google_project.this.number}/locations/global/workloadIdentityPools/${google_iam_workload_identity_pool.github.workload_identity_pool_id}/attribute.job_workflow_ref/${var.github_repository}/${var.deploy_workflow}@refs/heads/main"
}

# Runtime identity of the app (the Cloud Run service runs as it). It is created
# here, with no roles, so the apply and deploy identities can be allowed to act
# as this one account only instead of every service account in the project.
resource "google_service_account" "runtime" {
  project      = var.project_id
  account_id   = var.runtime_service_account_id
  display_name = "Cloud Run runtime of the home app"
  description  = "The identity the home Cloud Run service runs as. Holds only the homeAuthUsers custom role."
}

resource "google_service_account_iam_member" "runtime_user_apply" {
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_service_account_iam_member" "runtime_user_deploy" {
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deploy.email}"
}

# Read-only counterpart for pull-request and drift plans of the Cloud Run
# units: refreshing a domain mapping or a repository IAM policy needs
# permissions the predefined viewer roles do not include.
resource "google_project_iam_custom_role" "plan_run_reader" {
  project     = var.project_id
  role_id     = "planRunReader"
  title       = "Plan reader for Cloud Run units"
  description = "Read-only permissions for plans that the predefined viewer roles lack. Granted to the plan service account only."
  permissions = var.plan_extra_permissions
}

resource "google_project_iam_member" "plan_run_reader" {
  project = var.project_id
  role    = google_project_iam_custom_role.plan_run_reader.id
  member  = "serviceAccount:${google_service_account.plan.email}"
}

# Sign-in (#67): the app creates Identity Platform session cookies, checks them
# for revocation, revokes sessions and deletes users, with the Cloud Run
# metadata credentials (no key, no secret). Project IAM stays in this
# bootstrap unit: the CI apply identity cannot set project IAM.
resource "google_project_iam_custom_role" "runtime_auth_users" {
  project     = var.project_id
  role_id     = "homeAuthUsers"
  title       = "home app: Identity Platform sessions and users"
  description = "Create session cookies, read, update (revoke sessions) and delete Identity Platform users. Granted to the home runtime service account only."
  permissions = var.runtime_auth_permissions
}

resource "google_project_iam_member" "runtime_auth_users" {
  project = var.project_id
  role    = google_project_iam_custom_role.runtime_auth_users.id
  member  = "serviceAccount:${google_service_account.runtime.email}"
}
