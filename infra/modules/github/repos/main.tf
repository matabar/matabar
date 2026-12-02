data "github_user" "reviewer" {
  username = var.reviewer_username
}

import {
  to = github_repository.this
  id = var.repository_name
}

resource "github_repository" "this" {
  name        = var.repository_name
  description = var.repository_description
  # Public so rulesets and environment reviewers work on GitHub
  # Free. The repository holds no secrets; credentials live in Actions secrets
  # and WIF.
  # trivy:ignore:AVD-GIT-0001
  visibility   = "public"
  homepage_url = "https://${var.homepage_domain}"

  has_issues   = true
  has_projects = true
  has_wiki     = false

  # Squash only: the pull request title becomes the commit subject, so the
  # title check covers every commit on main.
  allow_merge_commit     = false
  allow_squash_merge     = true
  allow_rebase_merge     = false
  allow_auto_merge       = false
  delete_branch_on_merge = true
  allow_update_branch    = true

  # Always the PR title, even for a single-commit PR (the default would use
  # the commit subject there and bypass the title check).
  squash_merge_commit_title = "PR_TITLE"

  lifecycle {
    prevent_destroy = true
  }
}

# vulnerability_alerts on github_repository is deprecated. This import adopts
# the alerts already enabled on the repository.
import {
  to = github_repository_vulnerability_alerts.this
  id = var.repository_name
}

resource "github_repository_vulnerability_alerts" "this" {
  repository = github_repository.this.name
  enabled    = true

  lifecycle {
    prevent_destroy = true
  }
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
    deletion                = true
    non_fast_forward        = true
    required_linear_history = true

    pull_request {
      required_approving_review_count = 0
      dismiss_stale_reviews_on_push   = true
      allowed_merge_methods           = ["squash"]
    }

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

resource "github_repository_environment" "deploy" {
  repository  = github_repository.this.name
  environment = var.production_environment

  # The owner approves their own apply. prevent_self_review would deadlock
  # a repository with one person.
  prevent_self_review = false

  reviewers {
    users = [data.github_user.reviewer.id]
  }

  deployment_branch_policy {
    protected_branches     = true
    custom_branch_policies = false
  }
}

# Holds the plan GitHub App's key (GH_PLAN_APP_PRIVATE_KEY). That App needs
# Administration write, because GitHub returns the merge settings only to an
# admin, so its key is kept from pull request branches: only protected
# branches (main) may deploy to this environment. No reviewers: the drift and
# Deploy plans run unattended.
resource "github_repository_environment" "plan" {
  repository  = github_repository.this.name
  environment = var.plan_environment

  deployment_branch_policy {
    protected_branches     = true
    custom_branch_policies = false
  }
}

# Repository Actions variables (#100). The WIF_* ones were first set with
# `gh variable set` from the github-wif outputs; the unit imports them.
resource "github_actions_variable" "this" {
  for_each = var.actions_variables

  repository    = github_repository.this.name
  variable_name = each.key
  value         = each.value
}
