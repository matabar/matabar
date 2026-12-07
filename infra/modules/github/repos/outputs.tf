output "repository" {
  description = "Full name of the monorepo."
  value       = github_repository.this.full_name
}

output "production_environment" {
  description = "Environment of the apply job."
  value       = github_repository_environment.deploy.environment
}

output "plan_environment" {
  description = "Environment that holds the plan GitHub App's key."
  value       = github_repository_environment.plan.environment
}

output "dev_shell_environment" {
  description = "Environment that holds the dev shell GitHub App's key."
  value       = github_repository_environment.dev_shell.environment
}
