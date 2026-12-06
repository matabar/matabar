output "database_name" {
  description = "Full resource name of the database."
  value       = google_firestore_database.this.id
}

output "ttl_fields" {
  description = "TTL fields, as collection.field."
  value       = sort(keys(google_firestore_field.ttl))
}

output "rules_release" {
  description = "Name of the security rules release that denies every client."
  value       = google_firebaserules_release.firestore.name
}
