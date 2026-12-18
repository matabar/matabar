variable "project_id" {
  type        = string
  description = "GCP project that owns the pool and the CI service accounts."
}

variable "state_buckets" {
  type        = list(string)
  description = "State buckets (more than one only while state moves between buckets, #253). Plan gets read access and the seeding grants on each; apply gets object admin."

  validation {
    condition     = length(var.state_buckets) > 0
    error_message = "state_buckets must name at least one bucket."
  }
}

variable "github_repository" {
  type        = string
  description = "GitHub repository allowed to federate, as owner/name."
}

variable "github_owner" {
  type        = string
  description = "GitHub user or organization that owns github_repository."
}

variable "pool_id" {
  type        = string
  description = "Workload Identity pool id."
  default     = "github-actions"
}

variable "plan_provider_id" {
  type        = string
  description = "Workload Identity provider id used by pull-request plans."
  default     = "github-plan"
}

variable "apply_provider_id" {
  type        = string
  description = "Workload Identity provider id used by the production apply."
  default     = "github-apply"
}

variable "plan_service_account_id" {
  type        = string
  description = "Account id for the read-only plan service account."
  default     = "github-tf-plan"
}

variable "apply_service_account_id" {
  type        = string
  description = "Account id for the apply service account."
  default     = "github-tf-apply"
}

variable "plan_project_roles" {
  type        = list(string)
  description = "Project roles granted to the plan service account. Keep this read-only."
  default     = ["roles/browser"]
}

variable "apply_project_roles" {
  type        = list(string)
  description = "Project roles granted to the apply service account."
  default     = ["roles/browser"]
}

variable "production_environment" {
  type        = string
  description = "GitHub environment name that gates apply. The apply provider requires this claim."
  default     = "production"
}

variable "deploy_provider_id" {
  type        = string
  description = "Workload Identity provider id used by the application deploy workflow."
  default     = "github-deploy"
}

variable "deploy_service_account_id" {
  type        = string
  description = "Account id for the service account that pushes images and deploys new Cloud Run revisions."
  default     = "github-deploy-home"
}

variable "deploy_workflow" {
  type        = string
  description = "Workflow file (path in the repository) that may impersonate the deploy service account, from main only."
  default     = ".github/workflows/deploy-home.yml"
}

variable "domain_mapping_permissions" {
  type        = list(string)
  description = "Permissions of the custom role that lets the apply service account manage Cloud Run domain mappings. Predefined Cloud Run roles do not cover them."
  default = [
    "run.domainmappings.create",
    "run.domainmappings.delete",
    "run.domainmappings.get",
    "run.domainmappings.list",
    "run.domainmappings.update",
  ]
}

variable "runtime_service_account_id" {
  type        = string
  description = "Account id of the Cloud Run runtime service account. The apply and deploy identities may act as this account only. Must match the id the Cloud Run unit uses."
  default     = "home-run"
}

variable "plan_extra_permissions" {
  type        = list(string)
  description = "Read-only permissions of the custom role for the plan service account that the predefined viewer roles lack: Cloud Run domain mappings, Artifact Registry repository IAM policies, the Identity Platform configuration including the Google provider's client secret (the predefined viewer roles lack getSecret and include user data), the Firebase Hosting site, the list of enabled APIs, Firestore database, field and rules metadata (no document data), and the App Check resources of the sign-in page (Firebase web app, App Check configs, reCAPTCHA Enterprise key)."
  default = [
    "run.domainmappings.get",
    "run.domainmappings.list",
    "artifactregistry.repositories.getIamPolicy",
    "firebaseauth.configs.get",
    "firebaseauth.configs.getSecret",
    # identity-platform unit: the Firebase Hosting default site (#100).
    "firebasehosting.sites.get",
    # Drift check of the enabled API set (#100).
    "serviceusage.services.list",
    # firestore unit (#303): database metadata (getMetadata, not get, which
    # starts transactions), TTL field policies, and the rules release.
    "datastore.databases.getMetadata",
    "datastore.databases.list",
    "datastore.schemas.get",
    "datastore.schemas.list",
    "firebaserules.releases.get",
    "firebaserules.releases.list",
    "firebaserules.rulesets.get",
    "firebaserules.rulesets.list",
    # identity-platform unit, App Check (#377): the Firebase web app, its App
    # Check reCAPTCHA Enterprise registration, the App Check service config
    # and the reCAPTCHA Enterprise key. No predefined viewer role held here
    # covers them.
    "firebase.clients.get",
    "firebaseappcheck.recaptchaEnterpriseConfig.get",
    "firebaseappcheck.services.get",
    "recaptchaenterprise.keys.get",
  ]
}

variable "app_check_permissions" {
  type        = list(string)
  description = "Permissions of the custom role that lets the apply service account manage App Check for the sign-in page (#377): create, read and update the Firebase web app, read and update its App Check reCAPTCHA Enterprise config and the App Check service configs, and manage reCAPTCHA Enterprise keys. It cannot delete or undelete web apps or touch App Check debug tokens; roles/firebase.admin, roles/firebaseappcheck.admin and roles/recaptchaenterprise.admin could."
  default = [
    # Firebase web app. firebase.projects.get is in every predefined Firebase
    # role; creating an app is a long-running operation polled on the
    # Firebase project.
    "firebase.clients.create",
    "firebase.clients.get",
    "firebase.clients.update",
    "firebase.projects.get",
    # The app's reCAPTCHA Enterprise provider config and the per-service
    # enforcement mode (destroying a service config also only updates it).
    "firebaseappcheck.recaptchaEnterpriseConfig.get",
    "firebaseappcheck.recaptchaEnterpriseConfig.update",
    "firebaseappcheck.services.get",
    "firebaseappcheck.services.update",
    # The site key of the sign-in page.
    "recaptchaenterprise.keys.create",
    "recaptchaenterprise.keys.get",
    "recaptchaenterprise.keys.update",
    "recaptchaenterprise.keys.delete",
  ]
}

variable "identity_platform_config_permissions" {
  type        = list(string)
  description = "Permissions of the custom role that lets the apply service account configure Identity Platform and its Google provider (the owner initializes it once; see docs/infrastructure/sign-in.md). roles/identityplatform.admin would also give it every user and session."
  default = [
    "firebaseauth.configs.create",
    "firebaseauth.configs.get",
    "firebaseauth.configs.update",
    "firebaseauth.configs.getSecret",
    # The Firebase Hosting default site that serves /__/auth/* (#100). It
    # cannot be created or deleted, only read and updated.
    "firebasehosting.sites.get",
    "firebasehosting.sites.update",
  ]
}

variable "secret_container_permissions" {
  type        = list(string)
  description = "Permissions of the custom role that lets the apply service account manage secret containers and their IAM and read secret values (for the identity-platform data source). It cannot add, disable or destroy versions; roles/secretmanager.admin could."
  default = [
    "secretmanager.secrets.create",
    "secretmanager.secrets.get",
    "secretmanager.secrets.list",
    "secretmanager.secrets.update",
    "secretmanager.secrets.delete",
    "secretmanager.secrets.getIamPolicy",
    "secretmanager.secrets.setIamPolicy",
    "secretmanager.versions.get",
    "secretmanager.versions.list",
    "secretmanager.versions.access",
  ]
}

variable "runtime_auth_permissions" {
  type        = list(string)
  description = "Permissions of the custom role granted to the runtime service account so the app can create session cookies, check them for revocation (get), revoke sessions (update) and delete a user in Identity Platform. No predefined role is narrower than firebaseauth.admin."
  default = [
    "firebaseauth.users.createSession",
    "firebaseauth.users.get",
    "firebaseauth.users.update",
    "firebaseauth.users.delete",
  ]
}

variable "firestore_database_id" {
  type        = string
  description = "Id of the Firestore database the runtime service account may read and write (the IAM condition names it). Must match the database the firestore unit creates."
  default     = "(default)"

  validation {
    condition     = can(regex("^(\\(default\\)|[a-z][a-z0-9-]{2,61}[a-z0-9])$", var.firestore_database_id))
    error_message = "firestore_database_id must be (default) or a valid Firestore database id."
  }
}

variable "firestore_config_permissions" {
  type        = list(string)
  description = "Permissions of the custom role that lets the apply service account manage the Firestore database, its TTL field policies and the Firebase security rules release. roles/datastore.owner and roles/firebaserules.admin would also give it every document, exports, imports and deleting the database."
  default = [
    # The database: create, read metadata, update (point-in-time recovery,
    # delete protection). No datastore.databases.get, which starts
    # transactions, and no delete: the unit abandons the database on destroy.
    "datastore.databases.create",
    "datastore.databases.getMetadata",
    "datastore.databases.list",
    "datastore.databases.update",
    # TTL field policies. The TTL docs name datastore.indexes.*; the Firestore
    # IAM page says those were renamed datastore.schemas.* and the old names
    # remain an alias (https://cloud.google.com/firestore/docs/security/iam).
    # roles/datastore.indexAdmin, which manages fields, lists datastore.schemas.*.
    "datastore.schemas.get",
    "datastore.schemas.list",
    "datastore.schemas.update",
    # Long-running operations of database creation and field updates.
    "datastore.operations.get",
    "datastore.operations.list",
    # The deny-all rules: a ruleset is replaced on every change, and the
    # release points cloud.firestore at it.
    "firebaserules.rulesets.create",
    "firebaserules.rulesets.delete",
    "firebaserules.rulesets.get",
    "firebaserules.rulesets.list",
    "firebaserules.releases.create",
    "firebaserules.releases.delete",
    "firebaserules.releases.get",
    "firebaserules.releases.list",
    "firebaserules.releases.update",
  ]
}

variable "firebase_admin_sdk_service_account_id" {
  type        = string
  description = "Account id of the deleted Firebase Admin SDK service account that Firebase created, to keep its project roles (token creator, sdkAdminServiceAgent) removed. Null leaves them unmanaged."
  default     = null
}

variable "billing_account" {
  type        = string
  description = "Billing account (XXXXXX-XXXXXX-XXXXXX) on which the plan and apply service accounts get the billing roles below. Null grants none."
  default     = null

  validation {
    condition     = var.billing_account == null || can(regex("^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$", var.billing_account))
    error_message = "billing_account must look like 012345-6789AB-CDEF01."
  }
}

variable "plan_billing_account_roles" {
  type        = list(string)
  description = "Billing account roles granted to the plan service account. Keep this read-only."
  default     = []
}

variable "apply_billing_account_roles" {
  type        = list(string)
  description = "Billing account roles granted to the apply service account."
  default     = []
}
