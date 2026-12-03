resource "google_project" "project" {
  name            = var.name
  project_id      = var.project_id
  billing_account = var.billing_account
  org_id          = var.org_id
  folder_id       = var.folder_id

  # No default VPC with permissive firewall rules; this project runs no VMs.
  auto_create_network = false
}

resource "google_project_service" "services" {
  for_each           = toset(concat(var.bootstrap_services, var.enabled_services))
  project            = google_project.project.project_id
  service            = each.key
  disable_on_destroy = false
}

# Firebase on the project. Identity Platform's initializeAuth added it
# (#67), and the Firebase Hosting default site serves the sign-in handler.
# The unit adopts it with an import. The API cannot remove Firebase from a
# project, so it must never be destroyed.
resource "google_firebase_project" "this" {
  count    = var.firebase_enabled ? 1 : 0
  provider = google-beta

  project = google_project.project.project_id

  lifecycle {
    prevent_destroy = true
  }
}

# The default Compute Engine service account was deleted by hand during the
# cleanup of #95 (2026-12-02; it held roles/editor). This states that in code:
# on create, the resource deletes any default service account it finds (none
# exist today, so it changes nothing). Enabling the Compute API again may
# bring a default account back; the API drift check in project-checks reports
# the API, and replacing this resource deletes such an account. restore_policy
# NONE: removing this resource never brings an account back.
resource "google_project_default_service_accounts" "this" {
  count = var.delete_default_service_accounts ? 1 : 0

  project        = google_project.project.project_id
  action         = "DELETE"
  restore_policy = "NONE"

  # Lists service accounts through the IAM API: on a new project, enable it
  # first.
  depends_on = [google_project_service.services]
}
