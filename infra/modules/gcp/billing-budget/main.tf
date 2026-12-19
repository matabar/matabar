# A monthly budget on the billing account that counts one project's spend only
# (#491). Alerts go to the billing account's administrators and users, Google's
# default recipients, so no address is committed to this public repository.
# There is no all_updates_rule: the provider requires a Pub/Sub topic or a
# monitoring channel in it, and without one the default recipients stay on.
resource "google_billing_budget" "this" {
  billing_account = var.billing_account
  display_name    = var.display_name

  budget_filter {
    projects               = ["projects/${var.project_number}"]
    calendar_period        = "MONTH"
    credit_types_treatment = "INCLUDE_ALL_CREDITS"
  }

  # No currency_code: the amount is in the billing account's own currency.
  amount {
    specified_amount {
      units = tostring(var.monthly_amount)
    }
  }

  dynamic "threshold_rules" {
    for_each = var.actual_spend_thresholds
    content {
      threshold_percent = threshold_rules.value
      spend_basis       = "CURRENT_SPEND"
    }
  }

  dynamic "threshold_rules" {
    for_each = var.forecast_spend_thresholds
    content {
      threshold_percent = threshold_rules.value
      spend_basis       = "FORECASTED_SPEND"
    }
  }
}
