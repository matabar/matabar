# The Billing Budgets API refuses user credentials without a quota project
# (the provider's docs: a 403 unless billing_project and user_project_override
# are set). This unit is applied with the owner's user credentials, so the
# budget alone uses a provider that bills its calls to this project. The
# default provider keeps no quota project, so creating the project itself on a
# rebuild does not depend on the project existing.
provider "google" {
  alias = "billing_budget"

  billing_project       = var.project_id
  user_project_override = true
}

# A monthly budget on the billing account, counting this project's spend only
# (#491). Alerts go to the billing account's administrators and users, Google's
# default recipients, so no address is committed to this public repository.
# No all_updates_rule: the provider requires a Pub/Sub topic or a monitoring
# channel in it, and without one the default recipients stay on.
resource "google_billing_budget" "this" {
  count    = var.budget == null ? 0 : 1
  provider = google.billing_budget

  billing_account = var.billing_account
  display_name    = "${var.project_id} monthly"

  budget_filter {
    projects               = ["projects/${google_project.project.number}"]
    calendar_period        = "MONTH"
    credit_types_treatment = "INCLUDE_ALL_CREDITS"
  }

  amount {
    specified_amount {
      units = tostring(var.budget.monthly_amount)
    }
  }

  dynamic "threshold_rules" {
    for_each = var.budget.actual_spend_thresholds
    content {
      threshold_percent = threshold_rules.value
      spend_basis       = "CURRENT_SPEND"
    }
  }

  dynamic "threshold_rules" {
    for_each = var.budget.forecast_spend_thresholds
    content {
      threshold_percent = threshold_rules.value
      spend_basis       = "FORECASTED_SPEND"
    }
  }

  # billingbudgets.googleapis.com must be enabled on the quota project first.
  depends_on = [google_project_service.services]
}
