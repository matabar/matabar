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

variable "reviewer_username" {
  type        = string
  description = "GitHub user required to approve deployments to the production environment."
}

variable "production_environment" {
  type        = string
  description = "Environment that gates apply workflows."
  default     = "production"
}

variable "plan_environment" {
  type        = string
  description = "Environment that holds the plan GitHub App's key. Only protected branches (main) may use it, so pull request plans never get that token."
  default     = "github-plan"
}

variable "required_checks" {
  type        = list(string)
  description = "Status check contexts required before merging to the default branch."
  default     = ["ci"]
}
