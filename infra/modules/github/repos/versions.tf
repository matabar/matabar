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
    # Configures nothing. The unit's state still names integrations/github
    # for its resources until an apply rewrites them to matabar/github, and
    # OpenTofu installs every provider the state names, so this keeps that
    # release pinned with its lock-file hashes (a read-only lock file cannot
    # hold a provider that only the state names). Remove it once the state no
    # longer names integrations/github
    # (docs/infrastructure/github-repositories.md).
    github-upstream = {
      source  = "integrations/github"
      version = "6.13.0"
    }
    # Manages no resource any more. The state still holds the restapi_object of
    # private vulnerability reporting (#202) until an apply of the removed
    # block in main.tf forgets it (#222); remove it after that (#470).
    restapi = {
      source  = "Mastercard/restapi"
      version = "3.0.0"
    }
  }
}
