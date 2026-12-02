output "resource_records" {
  description = "DNS records Google asks for. Published in the DNS unit; this output is for checking them."
  value       = try(google_cloud_run_domain_mapping.this.status[0].resource_records, [])
}
