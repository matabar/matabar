terraform {
  required_version = ">= 1.13.10, < 1.14.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
    # google_firebase_hosting_site and google_firebase_web_app exist only in the
    # beta provider.
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "8.12.0"
    }
  }
}
