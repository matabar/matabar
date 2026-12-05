locals {
  environment = "prod"

  # Single source for the GCP project. Change project_id here if the id is
  # already taken; do not repeat it in modules.
  project_name = "matabar-prod"
  project_id   = "matabar-online-prod"
  # Assigned by Google at creation; Workload Identity provider names use it.
  # Read with: gcloud projects describe matabar-online-prod --format='value(projectNumber)'
  project_number  = "482460546203"
  billing_account = "01840C-61ACE5-5FE73D"

  # Leave both null to create the project with no organization parent.
  # A personal Google account usually has to do that. If the account is in
  # Cloud Identity or Workspace, set exactly one of these (the other stays null).
  org_id    = null
  folder_id = null

  # Every API enabled on the project, and no other (#100). The project unit
  # enables both lists; the project-checks unit warns in every plan, including
  # the daily drift plan, when the live set differs. Change them here only.
  project_bootstrap_services = [
    "cloudresourcemanager.googleapis.com",
    "serviceusage.googleapis.com",
    "cloudbilling.googleapis.com",
  ]
  project_services = [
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
    # Platform APIs that were turned on outside the project unit (#95). Listing them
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
    # (#95 says to leave them on). Adopted by imports in the project unit
    # (#100), so code equals the live set.
    "servicemanagement.googleapis.com",
    "storage-api.googleapis.com",
    "storage-component.googleapis.com",
  ]

  # The state bucket, created by europe-west4/bootstrap/tfstate. root.hcl
  # reads this. Named after the project id rather than a region (#253).
  state_bucket = "${local.project_id}-tfstate"

  # The europe-west3 bucket the state moved from (#253), created by
  # europe-west3/bootstrap/tfstate, which is being retired: nothing reads or
  # writes state there and CI has no grants on it. The owner destroys it in
  # code; the pull request that then deletes that unit removes this value.
  old_state_bucket = "matabar-prod-tfstate"

  github_owner = "matabar"
  domain       = "matabar.online"

  # Service accounts of the home app, created by the bootstrap-tier github-wif
  # unit. Units refer to them by these fixed addresses, never by its outputs
  # (the unit has local state, so CI cannot read them).
  home_runtime_service_account = "home-run@${local.project_id}.iam.gserviceaccount.com"
  home_deploy_service_account  = "github-deploy-home@${local.project_id}.iam.gserviceaccount.com"

  # Plan identity of CI (github-wif), for grants made by CI-applied units.
  ci_plan_service_account = "github-tf-plan@${local.project_id}.iam.gserviceaccount.com"
}
