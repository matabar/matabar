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

  # Monthly budget on the billing account for this project (#491), in the
  # account's own currency, with alerts at these fractions of actual and
  # forecast spend. The project unit applies it.
  budget = {
    monthly_amount            = 10
    actual_spend_thresholds   = [0.5, 0.9, 1.0]
    forecast_spend_thresholds = [1.0]
  }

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
    # Accounts (#298, #302): the Firestore (default) database that holds
    # profiles and photos, and the security rules that deny every client.
    "firestore.googleapis.com",
    "firebaserules.googleapis.com",
    # App Check for sign-in (#377): Firebase App Check, and reCAPTCHA
    # Enterprise, its attestation provider for the sign-in page.
    "firebaseappcheck.googleapis.com",
    "recaptchaenterprise.googleapis.com",
    # Turned on by Google and Firebase as dependencies of the APIs above
    # (#95 says to leave them on). Adopted by imports in the project unit
    # (#100), so code equals the live set.
    "servicemanagement.googleapis.com",
    "storage-api.googleapis.com",
    "storage-component.googleapis.com",
    # Turned on by Firebase when the App Check web app was created (#394,
    # Deploy on 2026-12-07); the daily drift plan found them (#425). Adopted
    # by imports in the project unit, like the three above.
    "fcmregistrations.googleapis.com",
    "firebaseappdistribution.googleapis.com",
    "firebaseinstallations.googleapis.com",
    # The project unit's billing budget (#491). The owner's user credentials
    # call it with this project as the quota project, so it is enabled here.
    "billingbudgets.googleapis.com",
  ]

  # The state bucket, created by europe-west4/bootstrap/tfstate. root.hcl
  # reads this. Named after the project id rather than a region (#253).
  state_bucket = "${local.project_id}-tfstate"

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
