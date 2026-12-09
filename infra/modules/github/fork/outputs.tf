output "repository" {
  description = "Full name of the fork."
  value       = github_repository.this.full_name
}

output "http_clone_url" {
  description = "HTTPS clone URL of the fork."
  value       = github_repository.this.http_clone_url
}
