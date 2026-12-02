resource "google_storage_bucket" "bucket" {
  name     = var.name
  project  = var.project_id
  location = var.location

  force_destroy               = var.force_destroy
  public_access_prevention    = "enforced"
  uniform_bucket_level_access = true

  versioning {
    enabled = true
  }

  dynamic "lifecycle_rule" {
    for_each = var.version_retention_count > 0 ? [1] : []
    content {
      action {
        type = "Delete"
      }
      condition {
        num_newer_versions = var.version_retention_count
        with_state         = "ARCHIVED"
      }
    }
  }

  # The count rule never removes old versions of a deleted object (no newer
  # version will exist) and keeps up to that many lock-file versions. This
  # one expires every noncurrent version after a fixed age.
  dynamic "lifecycle_rule" {
    for_each = var.noncurrent_version_retention_days > 0 ? [1] : []
    content {
      action {
        type = "Delete"
      }
      condition {
        days_since_noncurrent_time = var.noncurrent_version_retention_days
        with_state                 = "ARCHIVED"
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}
