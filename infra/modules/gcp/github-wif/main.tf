data "google_project" "this" {
  project_id = var.project_id
}

resource "google_service_account" "plan" {
  project      = var.project_id
  account_id   = var.plan_service_account_id
  display_name = "GitHub Actions Terraform plan"
  description  = "Read-only identity for pull-request plans. Cannot write GCP resources or existing state."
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

# Billing budgets (#491) live on the billing account, not the project, so the
# CI identities that plan and apply the billing-budget unit need roles there.
# Billing accounts take no project custom roles, so these are predefined ones
# (see variables). Only the owner, who administers the account, applies this.
resource "google_billing_account_iam_member" "plan" {
  for_each = var.billing_account == null ? toset([]) : toset(var.plan_billing_account_roles)

  billing_account_id = var.billing_account
  role               = each.value
  member             = "serviceAccount:${google_service_account.plan.email}"
}

resource "google_billing_account_iam_member" "apply" {
  for_each = var.billing_account == null ? toset([]) : toset(var.apply_billing_account_roles)

  billing_account_id = var.billing_account
  role               = each.value
  member             = "serviceAccount:${google_service_account.apply.email}"
}

# Plan refreshes state but does not lock it, so object view is enough (plus
# the seeding grants below for a unit with no state yet).
resource "google_storage_bucket_iam_member" "plan_state" {
  for_each = toset(var.state_buckets)

  bucket = each.value
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.plan.email}"
}

# Seeding the state of a new CI unit (#100, gap 14). On the first `init` of a
# unit with no state, the gcs backend writes an empty default.tfstate: it
# creates <prefix>/default.tflock, creates <prefix>/default.tfstate and deletes
# the lock, even with -lock=false. So the plan identity may create exactly
# those two object names under live/ and delete only lock objects. It cannot
# overwrite or delete an existing state: overwriting an object needs
# storage.objects.delete on it, which it has only for *.tflock. The state
# bucket uses uniform bucket-level access, which IAM conditions need.
resource "google_project_iam_custom_role" "state_seed_creator" {
  project     = var.project_id
  role_id     = "stateSeedCreator"
  title       = "Create new Terraform state and lock objects"
  description = "storage.objects.create only. Bound to the plan service account on the state bucket with a condition that limits it to live/**/default.tfstate and live/**/default.tflock, so a new CI unit's first init can write its empty state."
  permissions = ["storage.objects.create"]
}

resource "google_project_iam_custom_role" "state_lock_remover" {
  project     = var.project_id
  role_id     = "stateLockRemover"
  title       = "Delete Terraform lock objects"
  description = "storage.objects.delete only. Bound to the plan service account on the state bucket with a condition that limits it to live/**/default.tflock, so the first init can release the lock it took."
  permissions = ["storage.objects.delete"]
}

# A new custom role is not usable in a bucket binding for a short while: the
# first apply failed with "Role ... does not exist in the resource's
# hierarchy" and converged on a second apply about 30 seconds later. Wait
# before binding the roles, so a rebuild converges in one apply. Replaced (and
# waits again) only if a role is recreated.
resource "time_sleep" "state_roles_propagation" {
  create_duration = "60s"

  triggers = {
    state_seed_creator = google_project_iam_custom_role.state_seed_creator.id
    state_lock_remover = google_project_iam_custom_role.state_lock_remover.id
  }
}

resource "google_storage_bucket_iam_member" "plan_state_seed" {
  for_each = toset(var.state_buckets)

  bucket = each.value
  role   = time_sleep.state_roles_propagation.triggers["state_seed_creator"]
  member = "serviceAccount:${google_service_account.plan.email}"

  condition {
    title       = "new-unit-state-and-lock"
    description = "Only live/**/default.tfstate and live/**/default.tflock."
    expression  = "resource.name.startsWith(\"projects/_/buckets/${each.value}/objects/live/\") && (resource.name.endsWith(\"/default.tfstate\") || resource.name.endsWith(\"/default.tflock\"))"
  }
}

resource "google_storage_bucket_iam_member" "plan_state_unlock" {
  for_each = toset(var.state_buckets)

  bucket = each.value
  role   = time_sleep.state_roles_propagation.triggers["state_lock_remover"]
  member = "serviceAccount:${google_service_account.plan.email}"

  condition {
    title       = "lock-objects-only"
    description = "Only live/**/default.tflock."
    expression  = "resource.name.startsWith(\"projects/_/buckets/${each.value}/objects/live/\") && resource.name.endsWith(\"/default.tflock\")"
  }
}

resource "google_storage_bucket_iam_member" "plan_bucket" {
  for_each = toset(var.state_buckets)

  bucket = each.value
  role   = "roles/storage.legacyBucketReader"
  member = "serviceAccount:${google_service_account.plan.email}"
}

# Apply writes state and takes the GCS lock, which is an object write.
resource "google_storage_bucket_iam_member" "apply_state" {
  for_each = toset(var.state_buckets)

  bucket = each.value
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_storage_bucket_iam_member" "apply_bucket" {
  for_each = toset(var.state_buckets)

  bucket = each.value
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
  #
  # google.subject is not assertion.sub here (#152). The repository uses
  # GitHub's immutable subject format, so a push run's sub is
  # repo:<owner>@<id>/<repo>@<id>:ref:<ref>, and a branch longer than 71
  # characters takes it past Google's 127-byte limit on google.subject; the
  # token exchange then fails. The run id, attempt and event name are bounded
  # (under 60 bytes) and tell runs apart in audit logs; the run id leads to
  # the ref, actor and workflow in GitHub. No binding uses this subject (the
  # plan service account is bound to attribute.repository), so it grants
  # nothing. string() keeps the expression valid whether a claim is a string
  # or a number. The apply and deploy providers keep assertion.sub: they only
  # accept refs/heads/main, whose sub is at most 64 bytes.
  attribute_mapping = {
    "google.subject"             = "\"gh-run:\" + string(assertion.run_id) + \":\" + string(assertion.run_attempt) + \":\" + assertion.event_name"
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

# A new custom role is not usable in a binding for a short while (#121, #312):
# wait before binding the project custom roles below, so a rebuild converges in
# one apply. The bindings read the role ids from the triggers, so each waits for
# this sleep. Replaced (and waits again) only if a role is recreated; the other
# bindings keep their role ids and do not change.
resource "time_sleep" "project_roles_propagation" {
  create_duration = "60s"

  triggers = {
    run_domain_mappings            = google_project_iam_custom_role.run_domain_mappings.id
    plan_run_reader                = google_project_iam_custom_role.plan_run_reader.id
    runtime_auth_users             = google_project_iam_custom_role.runtime_auth_users.id
    identity_platform_config_admin = google_project_iam_custom_role.identity_platform_config_admin.id
    secret_containers_admin        = google_project_iam_custom_role.secret_containers_admin.id
  }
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
  role    = time_sleep.project_roles_propagation.triggers["run_domain_mappings"]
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
  # deploy_workflow is a reusable workflow that the Deploy workflow calls after
  # its apply (#373), and that is also dispatched by hand for a rollback. For a
  # job in a called workflow, GitHub's token names the called file in
  # job_workflow_ref (with the caller's ref, main), so both routes match this
  # condition and the binding below without naming the caller.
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
# here, holding only the homeAuthUsers role and the conditional Firestore grant
# below, so the apply and deploy identities can be allowed to act as this one
# account only instead of every service account in the project.
resource "google_service_account" "runtime" {
  project      = var.project_id
  account_id   = var.runtime_service_account_id
  display_name = "Cloud Run runtime of the home app"
  description  = "The identity the home Cloud Run service runs as. Holds only the homeAuthUsers custom role and roles/datastore.user on the (default) Firestore database."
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

# Read-only counterpart for pull-request and drift plans: refreshing a domain
# mapping, a repository IAM policy or the Identity Platform configuration (with
# its provider's client secret) needs permissions the predefined viewer roles
# do not include. The role id and title are kept to avoid recreating the role.
resource "google_project_iam_custom_role" "plan_run_reader" {
  project     = var.project_id
  role_id     = "planRunReader"
  title       = "Plan reader for Cloud Run units"
  description = "Read-only permissions for plans that the predefined viewer roles lack (Cloud Run, Artifact Registry, Identity Platform, Firebase Hosting, Firebase web apps, App Check, reCAPTCHA keys, enabled APIs, Firestore and rules metadata). Granted to the plan service account only."
  permissions = var.plan_extra_permissions
}

resource "google_project_iam_member" "plan_run_reader" {
  project = var.project_id
  role    = time_sleep.project_roles_propagation.triggers["plan_run_reader"]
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
  role    = time_sleep.project_roles_propagation.triggers["runtime_auth_users"]
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

# Accounts (#298, #302): the app reads and writes its documents in the
# Firestore (default) database with the Cloud Run metadata credentials. The
# condition limits the grant to that one database, so a later database gets no
# access by default. Project IAM stays in this bootstrap unit: the CI apply
# identity cannot set project IAM.
resource "google_project_iam_member" "runtime_firestore_user" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.runtime.email}"

  condition {
    title       = "one-firestore-database"
    description = "Only the ${var.firestore_database_id} Firestore database."
    expression  = "resource.name == \"projects/${var.project_id}/databases/${var.firestore_database_id}\""
  }
}

# Apply identity for the firestore unit (#303): the database, its TTL field
# policies and the security rules releases, never documents. It has
# datastore.databases.getMetadata, not datastore.databases.get (which starts
# transactions), and no entity, export, import, bulk-delete, clone or
# database-delete permission: the unit abandons the database on destroy.
resource "google_project_iam_custom_role" "firestore_config_admin" {
  project     = var.project_id
  role_id     = "firestoreConfigAdmin"
  title       = "Firestore configuration admin"
  description = "Create and update Firestore databases, their TTL field policies and Firebase security rules releases; cannot read, write or delete documents or delete a database. Granted to the apply service account only."
  permissions = var.firestore_config_permissions
}

# A new custom role is not usable in a binding for a short while (#121): wait
# before binding it, so the owner's apply converges in one run. Replaced (and
# waits again) only if the role is recreated.
resource "time_sleep" "firestore_role_propagation" {
  create_duration = "60s"

  triggers = {
    firestore_config_admin = google_project_iam_custom_role.firestore_config_admin.id
  }
}

resource "google_project_iam_member" "apply_firestore_config" {
  project = var.project_id
  role    = time_sleep.firestore_role_propagation.triggers["firestore_config_admin"]
  member  = "serviceAccount:${google_service_account.apply.email}"
}

# Apply identity for the identity-platform unit (#67): the configuration, the
# Google provider and the Firebase Hosting default site, never users or sessions.
resource "google_project_iam_custom_role" "identity_platform_config_admin" {
  project     = var.project_id
  role_id     = "identityPlatformConfigAdmin"
  title       = "Identity Platform configuration admin"
  description = "Initialize and configure Identity Platform and its sign-in providers, and read and update the Firebase Hosting site that serves its auth handler; no access to users. Granted to the apply service account only."
  permissions = var.identity_platform_config_permissions
}

resource "google_project_iam_member" "apply_identity_platform_config" {
  project = var.project_id
  role    = time_sleep.project_roles_propagation.triggers["identity_platform_config_admin"]
  member  = "serviceAccount:${google_service_account.apply.email}"
}

# Apply identity for App Check on sign-in (#377), used by the identity-platform
# unit: one Firebase web app, its App Check reCAPTCHA Enterprise config, the
# App Check service config of identitytoolkit and the reCAPTCHA Enterprise
# key. A role of its own rather than more permissions in
# identityPlatformConfigAdmin, which configures Identity Platform itself. No
# web app delete and no debug tokens.
resource "google_project_iam_custom_role" "app_check_admin" {
  project     = var.project_id
  role_id     = "appCheckAdmin"
  title       = "App Check admin for sign-in"
  description = "Create, read and update Firebase web apps, their App Check reCAPTCHA Enterprise config and App Check service configs, and manage reCAPTCHA Enterprise keys; no web app delete, no debug tokens. Granted to the apply service account only."
  permissions = var.app_check_permissions
}

# A new custom role is not usable in a binding for a short while (#121): wait
# before binding it, so the owner's apply converges in one run. A sleep of its
# own, so adding it does not replace project_roles_propagation. Replaced (and
# waits again) only if the role is recreated.
resource "time_sleep" "app_check_role_propagation" {
  create_duration = "60s"

  triggers = {
    app_check_admin = google_project_iam_custom_role.app_check_admin.id
  }
}

resource "google_project_iam_member" "apply_app_check" {
  project = var.project_id
  role    = time_sleep.app_check_role_propagation.triggers["app_check_admin"]
  member  = "serviceAccount:${google_service_account.apply.email}"
}

# Apply identity: secret containers and their IAM, and reading values for the
# identity-platform data source. Adding, disabling or destroying versions is
# left to the owner.
resource "google_project_iam_custom_role" "secret_containers_admin" {
  project     = var.project_id
  role_id     = "secretContainersAdmin"
  title       = "Secret containers admin"
  description = "Create, update and delete secrets and their IAM, and read secret values; cannot add or destroy versions. Granted to the apply service account only."
  permissions = var.secret_container_permissions
}

resource "google_project_iam_member" "apply_secret_containers" {
  project = var.project_id
  role    = time_sleep.project_roles_propagation.triggers["secret_containers_admin"]
  member  = "serviceAccount:${google_service_account.apply.email}"
}

# Firebase Admin SDK service agent account (#100, #95 3.1). Firebase created it
# when it was added to the project (2026-12-02) and gave it project-wide
# roles/iam.serviceAccountTokenCreator (it could mint tokens for every service
# account, the apply identity included) and roles/firebase.sdkAdminServiceAgent.
# Nothing in this repository uses it: sign-in works with it disabled. The
# account is deleted (it was adopted as google_service_account.firebase_admin_sdk
# and is destroyed by leaving the configuration). These keep both roles removed,
# so a plan shows a binding if Firebase ever creates the account again.
locals {
  firebase_admin_sdk_member = var.firebase_admin_sdk_service_account_id == null ? null : "serviceAccount:${var.firebase_admin_sdk_service_account_id}@${var.project_id}.iam.gserviceaccount.com"
}

resource "google_project_iam_member_remove" "firebase_admin_sdk_token_creator" {
  count = local.firebase_admin_sdk_member == null ? 0 : 1

  project = var.project_id
  role    = "roles/iam.serviceAccountTokenCreator"
  member  = local.firebase_admin_sdk_member
}

# This binding must be removed before the account is deleted, or the policy
# keeps a deleted:serviceAccount: entry. OpenTofu does not order the account's
# destroy after this create, so the owner applies this resource with -target
# first (docs/infrastructure/firebase-service-account.md, "Firebase service account and Hosting permissions").
resource "google_project_iam_member_remove" "firebase_admin_sdk_service_agent" {
  count = local.firebase_admin_sdk_member == null ? 0 : 1

  project = var.project_id
  role    = "roles/firebase.sdkAdminServiceAgent"
  member  = local.firebase_admin_sdk_member
}
