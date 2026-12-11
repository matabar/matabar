terraform {
  required_version = ">= 1.13.10, < 1.14.0"

  required_providers {
    # matabar/terraform-provider-github, installed from the filesystem mirror
    # that infra:provider-mirror fills from infra/provider-mirror.sha256; the
    # unit's CLI config sends this address nowhere else
    # (docs/infrastructure/github-repositories.md). Bump it together with
    # those pins and this module's .terraform.lock.hcl.
    github = {
      source  = "matabar/github"
      version = "6.14.0-pvr.2"
    }
    # Only for private vulnerability reporting, which no integrations/github
    # release manages yet (#202). Remove it when the official resource ships.
    restapi = {
      source  = "Mastercard/restapi"
      version = "3.0.0"
    }
  }
}
