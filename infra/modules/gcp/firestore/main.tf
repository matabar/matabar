# A Firestore Native database reached only from servers with IAM credentials:
# point-in-time recovery (7 days) and no backup schedule, delete protection,
# TTL policies, and a security rules release that denies every client.

resource "google_firestore_database" "this" {
  project     = var.project_id
  name        = var.database_id
  location_id = var.location_id
  type        = "FIRESTORE_NATIVE"

  concurrency_mode            = "PESSIMISTIC"
  app_engine_integration_mode = "DISABLED"

  # Recovery copies: 7 days of point-in-time recovery. No
  # google_firestore_backup_schedule, so nothing is kept longer.
  point_in_time_recovery_enablement = "POINT_IN_TIME_RECOVERY_ENABLED"

  # Google refuses to delete the database while this is on, and the apply
  # identity has no permission to delete it either.
  delete_protection_state = "DELETE_PROTECTION_ENABLED"

  # Removing the resource from code drops it from state and never deletes the
  # data.
  deletion_policy = "ABANDON"

  # A change that forces replacement (location, type, id) fails at plan
  # instead of abandoning this database and failing to create another.
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_firestore_field" "ttl" {
  for_each = { for f in var.ttl_fields : "${f.collection}.${f.field}" => f }

  project    = var.project_id
  database   = google_firestore_database.this.name
  collection = each.value.collection
  field      = each.value.field

  # Indexing stays inherited from the database defaults.
  ttl_config {}
}

resource "google_firebaserules_ruleset" "firestore" {
  project = var.project_id

  source {
    files {
      name    = "firestore.rules"
      content = file("${path.module}/firestore.rules")
    }
  }

  # A ruleset cannot change in place: make the new one before the release
  # moves to it and the old one is deleted.
  lifecycle {
    create_before_destroy = true
  }
}

resource "google_firebaserules_release" "firestore" {
  project      = var.project_id
  name         = var.database_id == "(default)" ? "cloud.firestore" : "cloud.firestore/${var.database_id}"
  ruleset_name = "projects/${var.project_id}/rulesets/${google_firebaserules_ruleset.firestore.name}"

  # The release applies to the database, so it waits for it.
  depends_on = [google_firestore_database.this]
}
