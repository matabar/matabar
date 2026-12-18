variable "name" {
  type        = string
  description = "Display name of the GCP project."
}

variable "project_id" {
  type        = string
  description = "Globally unique GCP project id. Immutable after creation."
}

variable "billing_account" {
  type        = string
  description = "Billing account id (XXXXXX-XXXXXX-XXXXXX) to link. Supplied by the caller; the module has no default."

  validation {
    condition     = can(regex("^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$", var.billing_account))
    error_message = "billing_account must look like 012345-6789AB-CDEF01."
  }
}

variable "org_id" {
  type        = string
  description = "Organization id when the project is created under an organization. Null creates it with no parent."
  default     = null
}

variable "folder_id" {
  type        = string
  description = "Folder id when the project is created under a folder. Set at most one of org_id or folder_id."
  default     = null
}

variable "enabled_services" {
  type        = list(string)
  description = "APIs to enable in addition to the bootstrap services."
  default     = []
}

# Always-on APIs required to manage the project and enable other services.
variable "bootstrap_services" {
  type        = list(string)
  description = "APIs enabled on every project so later services can be turned on."
  default = [
    "cloudresourcemanager.googleapis.com",
    "serviceusage.googleapis.com",
    "cloudbilling.googleapis.com",
  ]
}

variable "firebase_enabled" {
  type        = bool
  description = "Manage Firebase on the project (google_firebase_project). Adding Firebase cannot be undone through the API."
  default     = false
}

variable "delete_default_service_accounts" {
  type        = bool
  description = "Delete the project's default service accounts (Compute Engine, App Engine) when they exist. Acts on create only."
  default     = false
}

variable "budget" {
  type = object({
    # Whole units of the billing account's own currency; the module sets no
    # currency code, so the budget always matches the account.
    monthly_amount = number
    # 1.0-based fractions of the amount, for example 0.5 for 50%.
    actual_spend_thresholds   = list(number)
    forecast_spend_thresholds = list(number)
  })
  description = "Monthly budget on the billing account, scoped to this project, with threshold alerts to the billing account's administrators and users. Null creates no budget."
  default     = null

  validation {
    condition     = var.budget == null || try(var.budget.monthly_amount > 0 && floor(var.budget.monthly_amount) == var.budget.monthly_amount, false)
    error_message = "budget.monthly_amount must be a whole number above zero."
  }

  validation {
    condition     = var.budget == null || try(alltrue([for t in concat(var.budget.actual_spend_thresholds, var.budget.forecast_spend_thresholds) : t > 0]), false)
    error_message = "Budget thresholds are 1.0-based fractions above zero (0.5 is 50%)."
  }
}
