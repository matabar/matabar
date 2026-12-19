output "budget_name" {
  description = "Resource name of the budget (billingAccounts/<account>/budgets/<id>)."
  value       = google_billing_budget.this.id
}
