output "pool_name" {
  description = "Full resource name of the Workload Identity pool."
  value       = google_iam_workload_identity_pool.github.name
}

output "plan_workload_identity_provider" {
  description = "Provider resource name for google-github-actions/auth on plan jobs. The GitHub unit sets the WIF_PLAN_PROVIDER repository variable from env.hcl (it must match)."
  value       = google_iam_workload_identity_pool_provider.plan.name
}

output "apply_workload_identity_provider" {
  description = "Provider resource name for google-github-actions/auth on apply jobs. The GitHub unit sets the WIF_APPLY_PROVIDER repository variable from env.hcl (it must match)."
  value       = google_iam_workload_identity_pool_provider.apply.name
}

output "plan_service_account" {
  description = "Plan service account email. The GitHub unit sets the WIF_PLAN_SERVICE_ACCOUNT repository variable from env.hcl (it must match)."
  value       = google_service_account.plan.email
}

output "apply_service_account" {
  description = "Apply service account email. The GitHub unit sets the WIF_APPLY_SERVICE_ACCOUNT repository variable from env.hcl (it must match)."
  value       = google_service_account.apply.email
}

output "deploy_workload_identity_provider" {
  description = "Provider resource name for google-github-actions/auth in the deploy workflow. The GitHub unit sets the WIF_DEPLOY_PROVIDER repository variable from env.hcl (it must match)."
  value       = google_iam_workload_identity_pool_provider.deploy.name
}

output "deploy_service_account" {
  description = "Deploy service account email. The GitHub unit sets the WIF_DEPLOY_SERVICE_ACCOUNT repository variable from env.hcl (it must match)."
  value       = google_service_account.deploy.email
}

output "runtime_service_account" {
  description = "Runtime service account email of the home Cloud Run service."
  value       = google_service_account.runtime.email
}
