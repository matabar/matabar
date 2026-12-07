output "auth_domain_subdomain" {
  description = "Firebase subdomain of the project (the host <subdomain>.firebaseapp.com serves /__/auth/handler; apps/home proxies it on its own domain). Check after apply whether it is the bare name or a full host."
  value       = google_identity_platform_config.this.client[0].firebase_subdomain
}

output "api_key_name" {
  description = "Resource name of the browser API key. Read the key string with: gcloud services api-keys get-key-string <name>."
  value       = google_apikeys_key.web.id
}

output "client_secret_secret" {
  description = "Secret Manager secret that holds the Google OAuth client secret."
  value       = google_secret_manager_secret.client_secret.id
}

output "google_provider_enabled" {
  description = "Whether the Google sign-in provider is configured."
  value       = var.google_client_id != null
}

output "web_app_id" {
  description = "Firebase app id of the apps/home web app (public; the App Check client passes it as appId)."
  value       = google_firebase_web_app.home.app_id
}

output "recaptcha_site_key" {
  description = "reCAPTCHA Enterprise site key of the sign-in page (public; it is sent to every browser)."
  value       = google_recaptcha_enterprise_key.web.name
}
