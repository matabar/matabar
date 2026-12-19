variable "billing_account" {
  type        = string
  description = "Id of the billing account that holds the budget (XXXXXX-XXXXXX-XXXXXX)."

  validation {
    condition     = can(regex("^[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}$", var.billing_account))
    error_message = "billing_account must look like 01840C-61ACE5-5FE73D."
  }
}

variable "project_number" {
  type        = string
  description = "Number of the project whose spend the budget counts. The Budgets API stores the filter by number, so an id would show as a change in every plan."

  validation {
    condition     = can(regex("^[0-9]+$", var.project_number))
    error_message = "project_number must be the project's number, not its id."
  }
}

variable "display_name" {
  type        = string
  description = "Name of the budget in the billing console and in the alert emails (at most 60 characters)."

  validation {
    condition     = length(var.display_name) > 0 && length(var.display_name) <= 60
    error_message = "display_name must be 1 to 60 characters."
  }
}

variable "monthly_amount" {
  type        = number
  description = "Budget per calendar month, in whole units of the billing account's own currency."

  validation {
    condition     = var.monthly_amount > 0 && floor(var.monthly_amount) == var.monthly_amount
    error_message = "monthly_amount must be a whole number above zero."
  }
}

variable "actual_spend_thresholds" {
  type        = list(number)
  description = "Fractions of the amount (0.5 is 50%) at which actual spend this month sends an alert."
  default     = [0.5, 0.9, 1.0]

  validation {
    condition     = alltrue([for t in var.actual_spend_thresholds : t > 0]) && length(var.actual_spend_thresholds) == length(distinct(var.actual_spend_thresholds))
    error_message = "actual_spend_thresholds must be distinct fractions above zero (0.5 is 50%)."
  }
}

variable "forecast_spend_thresholds" {
  type        = list(number)
  description = "Fractions of the amount (1.0 is 100%) at which the month's forecast spend sends an alert."
  default     = [1.0]

  validation {
    condition     = alltrue([for t in var.forecast_spend_thresholds : t > 0]) && length(var.forecast_spend_thresholds) == length(distinct(var.forecast_spend_thresholds))
    error_message = "forecast_spend_thresholds must be distinct fractions above zero (1.0 is 100%)."
  }
}
