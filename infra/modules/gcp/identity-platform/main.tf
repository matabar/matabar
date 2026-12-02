# Identity Platform for the project. Creating it calls initializeAuth; it
# cannot be deleted afterwards. Google is the only sign-in method: email,
# phone and anonymous sign-in stay off.
resource "google_identity_platform_config" "this" {
  project            = var.project_id
  authorized_domains = var.authorized_domains

  sign_in {
    allow_duplicate_emails = false

    anonymous {
      enabled = false
    }

    email {
      enabled           = false
      password_required = false
    }

    phone_number {
      enabled = false
    }
  }
}

# The container only. The value is added by the owner with gcloud and never
# appears in the repository, a variable file or a workflow.
resource "google_secret_manager_secret" "client_secret" {
  project   = var.project_id
  secret_id = var.client_secret_secret_id

  labels = {
    managed_by = "terragrunt"
    purpose    = "google-oauth-client-secret"
  }

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_iam_member" "accessor" {
  for_each = toset(var.secret_accessor_members)

  project   = var.project_id
  secret_id = google_secret_manager_secret.client_secret.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = each.value
}

# Read only once the provider is turned on (google_client_id set), so the first
# apply does not need a secret version yet. The provider has no write-only
# client_secret, so the value is stored in state (private bucket; accepted in
# #67). Plans show it as sensitive.
data "google_secret_manager_secret_version" "client_secret" {
  count = var.google_client_id == null ? 0 : 1

  project = var.project_id
  secret  = google_secret_manager_secret.client_secret.secret_id
}

resource "google_identity_platform_default_supported_idp_config" "google" {
  count = var.google_client_id == null ? 0 : 1

  project       = var.project_id
  idp_id        = "google.com"
  enabled       = true
  client_id     = var.google_client_id
  client_secret = data.google_secret_manager_secret_version.client_secret[0].secret_data

  depends_on = [google_identity_platform_config.this]
}

# Browser key for the client SDK on the sign-in page. Public by design (it is
# sent from every browser); restricted to the sign-in APIs and to our pages.
resource "google_apikeys_key" "web" {
  project      = var.project_id
  name         = var.api_key_id
  display_name = var.api_key_id

  restrictions {
    dynamic "api_targets" {
      for_each = var.api_key_services
      content {
        service = api_targets.value
      }
    }

    browser_key_restrictions {
      allowed_referrers = var.api_key_referrers
    }
  }
}
