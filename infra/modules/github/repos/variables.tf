variable "repository_name" {
  type        = string
  description = "Existing monorepo to import and protect. Example: matabar."
}

variable "repository_description" {
  type        = string
  description = "Description set on the repository."
}

variable "homepage_domain" {
  type        = string
  description = "Domain the site is served from; set as the repository homepage. Example: matabar.online."
}

variable "production_environment" {
  type        = string
  description = "Environment of the apply job: holds the apply App's key and is the environment claim the apply identity requires. Only protected branches (main) may use it."
  default     = "production"
}

variable "plan_environment" {
  type        = string
  description = "Environment that holds the plan GitHub App's key. Only protected branches (main) may use it, so pull request plans never get that token."
  default     = "github-plan"
}

variable "dev_shell_environment" {
  type        = string
  description = "Environment that holds the dev shell GitHub App's key, used by dev-shell-env-commit.yml. Only protected branches (main) may use it."
  default     = "dev-shell-env"
}

variable "required_checks" {
  type        = list(string)
  description = "Status check contexts required before merging to the default branch."
  default     = ["ci"]
}

variable "dependabot_security_updates" {
  type        = bool
  description = "Let Dependabot open security update pull requests. Vulnerability alerts are always on."
  default     = false
}

variable "issue_labels" {
  type = map(object({
    color       = string
    description = string
  }))
  description = "Labels to manage, by name; color is six hex digits without #. GitHub's default labels are left alone."
  default     = {}

  validation {
    condition     = alltrue([for label in values(var.issue_labels) : can(regex("^[0-9a-f]{6}$", label.color))])
    error_message = "issue_labels colors must be six lower-case hex digits without #."
  }
}

variable "actions_variables" {
  type        = map(string)
  description = "Repository Actions variables, by name. CI reads its Workload Identity settings from these, so a wrong value breaks every plan and apply."
  default     = {}

  validation {
    condition = alltrue([
      for name, value in var.actions_variables : can(regex("^[A-Z][A-Z0-9_]*$", name)) && length(trimspace(value)) > 0
    ])
    error_message = "actions_variables names must be upper case (A-Z, 0-9, _) and values must not be empty."
  }

  # The WIF_* variables are CI's own credentials: check their shape.
  validation {
    condition = alltrue([
      for name, value in var.actions_variables :
      !(startswith(name, "WIF_") && endswith(name, "_PROVIDER")) ||
      can(regex("^projects/[0-9]+/locations/global/workloadIdentityPools/[a-z0-9-]+/providers/[a-z0-9-]+$", value))
    ])
    error_message = "WIF_*_PROVIDER must be a full Workload Identity provider name (projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>)."
  }

  validation {
    condition = alltrue([
      for name, value in var.actions_variables :
      !(startswith(name, "WIF_") && endswith(name, "_SERVICE_ACCOUNT")) ||
      can(regex("^[a-z][a-z0-9-]+@[a-z][a-z0-9-]+\\.iam\\.gserviceaccount\\.com$", value))
    ])
    error_message = "WIF_*_SERVICE_ACCOUNT must be a service account email (<id>@<project>.iam.gserviceaccount.com)."
  }
}
