output "name" {
  description = "Service name."
  value       = google_cloud_run_v2_service.this.name
}

output "uri" {
  description = "Default run.app URL of the service."
  value       = google_cloud_run_v2_service.this.uri
}
