variable "source_owner" {
  type        = string
  description = "Owner of the repository to fork. Example: integrations."
}

variable "source_repo" {
  type        = string
  description = "Name of the repository to fork; the fork keeps this name. Example: terraform-provider-github."
}

variable "description" {
  type        = string
  description = "Description set on the fork: why it exists."
}

variable "allowed_merge_methods" {
  type        = list(string)
  description = "Merge methods the fork allows, and the ruleset on its default branch accepts. Squash is left out so a merged branch keeps its authors' commits."
  default     = ["merge", "rebase"]

  validation {
    condition     = length(var.allowed_merge_methods) > 0 && alltrue([for method in var.allowed_merge_methods : contains(["merge", "rebase"], method)])
    error_message = "allowed_merge_methods must list merge, rebase or both; squash would rewrite the authors' commits."
  }
}
