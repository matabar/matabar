terraform {
  required_version = ">= 1.13.10, < 1.14.0"

  required_providers {
    github = {
      source  = "integrations/github"
      version = "6.13.0"
    }
    # Only for private vulnerability reporting, which no integrations/github
    # release manages yet (#202). Remove it when the official resource ships.
    restapi = {
      source  = "Mastercard/restapi"
      version = "3.0.0"
    }
  }
}
