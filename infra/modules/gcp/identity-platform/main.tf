# Identity Platform for the project. It cannot be deleted. Google is the only
# sign-in method: email, phone and anonymous sign-in stay off.
#
# The owner initializes it once (initializeAuth, see docs/infrastructure/sign-in.md) and
# OpenTofu imports it. Creating it here would need the apply identity to add
# Firebase to the project (firebase.projects.update, serviceusage.services.enable),
# standing rights it otherwise never needs. After the import this block is a no-op.
import {
  to = google_identity_platform_config.this
  id = "projects/${var.project_id}/config"
}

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

  labels = merge(var.labels, { purpose = "google-oauth-client-secret" })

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

# The Firebase Hosting default site. Firebase created it when it was added to
# the project (#67); it serves https://<site>.firebaseapp.com/__/auth/*, which
# apps/home proxies for sign-in. A default site cannot be created or deleted,
# so it is adopted with an import (#100). app_id stays unset: linking a web
# app would change what the site serves.
import {
  for_each = var.hosting_site_id == null ? toset([]) : toset([var.hosting_site_id])
  to       = google_firebase_hosting_site.default[0]
  id       = "projects/${var.project_id}/sites/${each.value}"
}

resource "google_firebase_hosting_site" "default" {
  count    = var.hosting_site_id == null ? 0 : 1
  provider = google-beta

  project = var.project_id
  site_id = var.hosting_site_id

  lifecycle {
    prevent_destroy = true
  }
}

# App Check for the sign-in page (#378). The reCAPTCHA Enterprise score key
# the page runs in the browser. Its domain list also covers subdomains; no
# allow_all_domains and no testing options.
resource "google_recaptcha_enterprise_key" "web" {
  project      = var.project_id
  display_name = var.recaptcha_key_display_name
  labels       = var.labels

  web_settings {
    integration_type  = "SCORE"
    allowed_domains   = var.recaptcha_allowed_domains
    allow_amp_traffic = false
  }
}

# The Firebase web app App Check registers (apps/home). api_key_id ties it to
# home-web: without it Firebase associates or provisions a key of its own, and
# the one it provisioned before was unrestricted (docs/infrastructure/sign-in.md).
# ABANDON on destroy: the apply identity may not delete web apps (appCheckAdmin).
resource "google_firebase_web_app" "home" {
  provider = google-beta

  project         = var.project_id
  display_name    = var.web_app_display_name
  api_key_id      = google_apikeys_key.web.uid
  deletion_policy = "ABANDON"
}

# Registers the web app with the reCAPTCHA Enterprise provider: App Check
# exchanges the page's reCAPTCHA token for an App Check token that lives
# token_ttl.
resource "google_firebase_app_check_recaptcha_enterprise_config" "home" {
  project   = var.project_id
  app_id    = google_firebase_web_app.home.app_id
  site_key  = google_recaptcha_enterprise_key.web.name
  token_ttl = var.app_check_token_ttl
}

# App Check for Authentication (Identity Platform). UNENFORCED collects
# metrics and rejects nothing; ENFORCED rejects client requests without a valid
# App Check token. Destroying the resource turns it off.
resource "google_firebase_app_check_service_config" "auth" {
  project          = var.project_id
  service_id       = "identitytoolkit.googleapis.com"
  enforcement_mode = var.app_check_auth_enforcement_mode
}
