locals {
  environment = "prod"

  # Single source for the GCP project. Change project_id here if the id is
  # already taken; do not repeat it in modules.
  project_name    = "matabar-prod"
  project_id      = "matabar-online-prod"
  billing_account = "01840C-61ACE5-5FE73D"

  # Leave both null to create the project with no organization parent.
  # A personal Google account usually has to do that. If the account is in
  # Cloud Identity or Workspace, set exactly one of these (the other stays null).
  org_id    = null
  folder_id = null

  # Must match the bucket created by bootstrap/tfstate. root.hcl reads this.
  state_bucket = "matabar-prod-tfstate"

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
