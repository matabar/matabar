output "repository" {
  description = "Full name of the monorepo."
  value       = github_repository.this.full_name
}

output "production_environment" {
  description = "Environment that gates apply."
  value       = github_repository_environment.deploy.environment
}

output "reviewer" {
  description = "GitHub login required to approve production deployments."
  value       = data.github_user.reviewer.login
}

output "plan_environment" {
  description = "Environment that holds the plan GitHub App's key."
  value       = github_repository_environment.plan.environment
}
