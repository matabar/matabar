# A fork, made by GitHub's own fork API: the provider's owner must be the
# account of the token (a personal account forks into the token's user).
# Nothing else is sent to the source repository.
resource "github_repository" "this" {
  name         = var.source_repo
  fork         = "true"
  source_owner = var.source_owner
  source_repo  = var.source_repo
  description  = var.description

  # A fork of a public repository is public.
  # trivy:ignore:AVD-GIT-0001
  visibility = "public"

  # Work happens in pull requests on the fork; issues, projects and the wiki
  # stay with the source repository.
  has_issues   = false
  has_projects = false
  has_wiki     = false

  allow_merge_commit     = contains(var.allowed_merge_methods, "merge")
  allow_rebase_merge     = contains(var.allowed_merge_methods, "rebase")
  allow_squash_merge     = false
  allow_auto_merge       = false
  delete_branch_on_merge = true
  allow_update_branch    = true

  # The fork carries work that exists nowhere else until it is released.
  lifecycle {
    prevent_destroy = true
  }
}

# Dependabot alerts for the fork's dependencies, like matabar/matabar. The
# deprecated vulnerability_alerts argument of github_repository is not set.
resource "github_repository_vulnerability_alerts" "this" {
  repository = github_repository.this.name
  enabled    = true
}

# Actions on, so the source repository's checks run on the fork's pull
# requests. Its workflows hold no credentials of this account.
resource "github_actions_repository_permissions" "this" {
  repository           = github_repository.this.name
  enabled              = true
  allowed_actions      = "all"
  sha_pinning_required = false
}

# The workflow GITHUB_TOKEN is read-only by default and cannot approve pull
# requests; workflows ask for more with their own permissions block.
resource "github_workflow_repository_permissions" "this" {
  repository                       = github_repository.this.name
  default_workflow_permissions     = "read"
  can_approve_pull_request_reviews = false
}

resource "github_repository_ruleset" "main" {
  name        = "protect-main"
  repository  = github_repository.this.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  rules {
    deletion         = true
    non_fast_forward = true

    pull_request {
      required_approving_review_count = 0
      dismiss_stale_reviews_on_push   = true
      allowed_merge_methods           = var.allowed_merge_methods
    }

    # Strict: a pull request whose branch is behind main cannot merge until it
    # is updated, so the required checks ran on what would merge (#486).
    required_status_checks {
      strict_required_status_checks_policy = true
      do_not_enforce_on_create             = true

      dynamic "required_check" {
        for_each = toset(var.required_checks)
        content {
          context = required_check.value
        }
      }
    }
  }
}
