import {
  to = github_repository.this
  id = var.repository_name
}

resource "github_repository" "this" {
  name        = var.repository_name
  description = var.repository_description
  # Public so rulesets work on GitHub Free. The repository holds no secrets;
  # credentials live in Actions secrets and WIF.
  # trivy:ignore:AVD-GIT-0001
  visibility   = "public"
  homepage_url = "https://${var.homepage_domain}"

  has_issues   = true
  has_projects = true
  has_wiki     = false

  # Squash only: the pull request title becomes the commit subject, so the
  # title check covers every commit on main. Auto-merge stands in for the merge
  # queue, which GitHub offers only to organization-owned repositories (#224):
  # agents arm it after review and GitHub merges once ci is green on an
  # up-to-date branch.
  allow_merge_commit     = false
  allow_squash_merge     = true
  allow_rebase_merge     = false
  allow_auto_merge       = true
  delete_branch_on_merge = true
  allow_update_branch    = true

  # Always the PR title, even for a single-commit PR (the default would use
  # the commit subject there and bypass the title check).
  squash_merge_commit_title = "PR_TITLE"
  # GitHub's default, set so the code states it (#100).
  squash_merge_commit_message = "COMMIT_MESSAGES"

  # The live values, adopted (#100). Secret scanning and push protection are
  # on by default for public repositories; advanced_security cannot be set on
  # a public repository. Provider 6.13.0 neither sends nor reads non-provider
  # patterns (it would show a diff on every plan), and has no validity checks;
  # both are off and recorded in docs/infrastructure/github-repositories.md.
  security_and_analysis {
    secret_scanning {
      status = "enabled"
    }
    secret_scanning_push_protection {
      status = "enabled"
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Dependabot security update pull requests: off today (alerts are on, below).
# Adopted as is (#100).
import {
  to = github_repository_dependabot_security_updates.this
  id = var.repository_name
}

resource "github_repository_dependabot_security_updates" "this" {
  repository = github_repository.this.name
  enabled    = var.dependabot_security_updates
}

# Actions settings, adopted as they are (#100). "all" stays: "selected"
# without listing every action in use would break every workflow.
# AGENTS.md already requires full-SHA pins; enforcing that here
# (sha_pinning_required) is a separate decision.
import {
  to = github_actions_repository_permissions.this
  id = var.repository_name
}

resource "github_actions_repository_permissions" "this" {
  repository           = github_repository.this.name
  enabled              = true
  allowed_actions      = "all"
  sha_pinning_required = false
}

import {
  to = github_workflow_repository_permissions.this
  id = var.repository_name
}

# The GITHUB_TOKEN of a workflow is read-only by default and cannot approve
# pull requests; jobs ask for more with their own permissions block.
resource "github_workflow_repository_permissions" "this" {
  repository                       = github_repository.this.name
  default_workflow_permissions     = "read"
  can_approve_pull_request_reviews = false
}

# Labels this repository relies on (Dependabot only applies labels that
# exist). GitHub's default labels stay unmanaged. Adopted (#100).
import {
  for_each = var.issue_labels
  to       = github_issue_label.this[each.key]
  id       = "${var.repository_name}:${each.key}"
}

resource "github_issue_label" "this" {
  for_each = var.issue_labels

  repository  = github_repository.this.name
  name        = each.key
  color       = each.value.color
  description = each.value.description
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

# Private vulnerability reporting (#202): the Contact of the site's
# security.txt (#194). No integrations/github release manages it (6.13.0 has no
# argument or resource; github_repository_private_vulnerability_reporting is
# proposed in integrations/terraform-provider-github#2969), so it is set
# through the REST endpoint. PUT turns it on, GET reads {"enabled": ...} (a
# drift back to false shows as an update), DELETE turns it off. Replace this
# with the official resource once a provider release ships it (#222).
locals {
  private_vulnerability_reporting_path = "/repos/${github_repository.this.full_name}/private-vulnerability-reporting"
}

resource "restapi_object" "private_vulnerability_reporting" {
  path          = local.private_vulnerability_reporting_path
  object_id     = "private-vulnerability-reporting"
  create_method = "PUT"
  create_path   = local.private_vulnerability_reporting_path
  read_path     = local.private_vulnerability_reporting_path
  update_path   = local.private_vulnerability_reporting_path
  destroy_path  = local.private_vulnerability_reporting_path
  data          = jsonencode({ enabled = true })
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

# Holds the apply GitHub App's key (GH_APPLY_APP_PRIVATE_KEY), and its name
# is the environment claim the apply service account is bound to. Only
# protected branches (main) may deploy to it. No reviewers (#241): a merged
# pull request is already reviewed, and Deploy itself refuses a plan that
# destroys or replaces anything unless a manual run sets allow_destroy.
resource "github_repository_environment" "deploy" {
  repository  = github_repository.this.name
  environment = var.production_environment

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

# Holds the dev shell GitHub App's key (DEV_SHELL_APP_PRIVATE_KEY), which
# dev-shell-env-commit.yml uses to commit a regenerated CI dev shell file to a
# pull request branch (#372). That workflow runs on workflow_run, from main;
# only protected branches (main) may deploy here, so no pull request run can
# read the key. No reviewers: the commit is unattended.
resource "github_repository_environment" "dev_shell" {
  repository  = github_repository.this.name
  environment = var.dev_shell_environment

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
