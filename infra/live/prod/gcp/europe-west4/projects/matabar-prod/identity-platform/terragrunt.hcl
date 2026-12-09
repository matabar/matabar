include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/identity-platform"
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals
}

# Ordering only: the project unit enables identitytoolkit, secretmanager,
# apikeys, firebaseappcheck and recaptchaenterprise, and github-wif grants the
# plan and apply roles (appCheckAdmin and planRunReader for App Check). Both are
# bootstrap-tier with local state; shared values come from env.hcl.
dependencies {
  paths = [
    "../project",
    "../../../bootstrap/github-wif",
  ]
}

inputs = {
  project_id = local.env.project_id
  labels = {
    environment = local.env.environment
    managed_by  = "terragrunt"
  }

  # The sign-in page runs on the apex only.
  authorized_domains = [local.env.domain]
  api_key_referrers  = ["https://${local.env.domain}/*"]

  # App Check (#378): the reCAPTCHA Enterprise key runs on the apex (and would
  # on its subdomains, which reCAPTCHA allows with it).
  recaptcha_allowed_domains = [local.env.domain]

  # App Check enforcement for sign-in (#380): Identity Platform rejects client
  # requests without a valid App Check token. Rollback is a revert of the pull
  # request that set it (docs/infrastructure/sign-in.md, "Enforcement").
  app_check_auth_enforcement_mode = "ENFORCED"

  # The plan identity reads the secret when the Google provider is on.
  secret_accessor_members = ["serviceAccount:${local.env.ci_plan_service_account}"]

  # Firebase Hosting default site (id = project id) that serves /__/auth/*;
  # adopted with an import (#100).
  hosting_site_id = local.env.project_id

  # Google OAuth web client (public): the one console-made client
  # (docs/infrastructure/console-exception.md, "The one console exception"). Its secret must already be
  # a version of google-oauth-client-secret, or the plan fails reading it.
  google_client_id = "482460546203-tatrlh35bd5rbur6nes67i606ccm4qth.apps.googleusercontent.com"
}
