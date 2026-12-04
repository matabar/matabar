# Cloud Run domain mappings are a preview feature. The base domain must be
# verified in Search Console by an account the applying identity is an owner
# alongside (see docs/infrastructure/cloud-run-foundation.md, "Cloud Run foundation").
resource "google_cloud_run_domain_mapping" "this" {
  name     = var.domain
  location = var.location

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = var.service_name
  }
}
