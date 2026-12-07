variable "project_id" {
  type        = string
  description = "GCP project that runs Identity Platform. It needs billing, identitytoolkit.googleapis.com, and for App Check firebaseappcheck.googleapis.com and recaptchaenterprise.googleapis.com."
}

variable "authorized_domains" {
  type        = list(string)
  description = "Domains allowed to run the sign-in flow (the page that calls the client SDK)."
}

variable "client_secret_secret_id" {
  type        = string
  description = "Secret Manager secret id that holds the Google OAuth client secret. OpenTofu creates the container only; the owner adds the value as a version."
  default     = "google-oauth-client-secret"
}

variable "secret_accessor_members" {
  type        = list(string)
  description = "IAM members that may read the client secret's value (the plan identity, which reads it while planning the Google provider). The apply identity already reads it through the secretContainersAdmin custom role (github-wif)."
  default     = []
}

variable "labels" {
  type        = map(string)
  description = "Labels on the secret and the reCAPTCHA Enterprise key."
  default     = {}
}

variable "google_client_id" {
  type        = string
  description = "Client ID of the Google OAuth web client (public). Null keeps the Google provider off, for the first apply before the owner has added the secret value."
  default     = null

  validation {
    condition     = var.google_client_id == null || can(regex("^[0-9]+-[a-z0-9]+\\.apps\\.googleusercontent\\.com$", var.google_client_id))
    error_message = "google_client_id must be a Web client ID of the form <number>-<id>.apps.googleusercontent.com (the client ID, never the secret)."
  }
}

variable "api_key_id" {
  type        = string
  description = "Id of the browser API key the sign-in page uses. The key is public by design; its restrictions limit it."
  default     = "home-web"
}

variable "api_key_referrers" {
  type        = list(string)
  description = "HTTP referrers allowed to use the browser API key."
}

variable "api_key_services" {
  type        = list(string)
  description = "APIs the browser API key may call: the Identity Platform sign-in endpoints, the token service of the client SDK and the App Check token exchange."
  default = [
    "identitytoolkit.googleapis.com",
    "securetoken.googleapis.com",
    "firebaseappcheck.googleapis.com",
  ]
}

variable "hosting_site_id" {
  type        = string
  description = "Firebase Hosting default site to adopt (its id equals the project id). It serves the sign-in handler (/__/auth/*) that apps/home proxies. Null before adoption leaves it unmanaged; once it is in state, stop managing it with a removed block (null would plan a destroy, which prevent_destroy rejects)."
  default     = null
}

variable "recaptcha_key_display_name" {
  type        = string
  description = "Display name of the reCAPTCHA Enterprise score key of the sign-in page."
  default     = "home-web"
}

variable "recaptcha_allowed_domains" {
  type        = list(string)
  description = "Domains allowed to use the reCAPTCHA Enterprise key; their subdomains are allowed too."

  validation {
    condition     = length(var.recaptcha_allowed_domains) > 0
    error_message = "recaptcha_allowed_domains must name at least one domain (an empty list would not restrict the key)."
  }
}

variable "web_app_display_name" {
  type        = string
  description = "Display name of the Firebase web app that App Check registers for apps/home."
  default     = "home"
}

variable "app_check_token_ttl" {
  type        = string
  description = "Lifetime of the App Check tokens exchanged from reCAPTCHA Enterprise, in seconds with an s suffix, between 30 minutes and 7 days."
  default     = "3600s"

  validation {
    condition     = can(regex("^[0-9]+s$", var.app_check_token_ttl)) && try(tonumber(trimsuffix(var.app_check_token_ttl, "s")) >= 1800 && tonumber(trimsuffix(var.app_check_token_ttl, "s")) <= 604800, false)
    error_message = "app_check_token_ttl must be whole seconds with an s suffix, from 1800s to 604800s."
  }
}

variable "app_check_auth_enforcement_mode" {
  type        = string
  description = "App Check enforcement for Authentication (identitytoolkit.googleapis.com): UNENFORCED collects metrics only, ENFORCED rejects requests without a valid token."
  default     = "UNENFORCED"

  validation {
    condition     = contains(["UNENFORCED", "ENFORCED"], var.app_check_auth_enforcement_mode)
    error_message = "app_check_auth_enforcement_mode must be UNENFORCED or ENFORCED."
  }
}
