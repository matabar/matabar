# Read-only checks of project settings that no resource in a CI unit shows.
# A failed assertion is a warning in the plan and changes nothing. A failed
# request fails the plan, so a check that could not run is never "no drift".

data "google_client_config" "this" {}

# The enabled API set. google_project_service is not authoritative, and the
# project unit is bootstrap tier, so neither CI plans nor the daily drift plan
# would see an API enabled or disabled outside code. The provider has no data
# source that lists enabled services, so this calls the Service Usage API
# directly with the plan identity's token (serviceusage.services.list,
# planRunReader). The token is in the data sources, so this module must only
# ever be planned, never applied (the unit excludes apply): state would keep
# it. A top-level data source (not one scoped to the check) is read during the
# plan and not printed, and a network error fails the plan.
# One page of up to 200 services; the project has 23, so no pagination.
data "http" "enabled_services" {
  url = "https://serviceusage.googleapis.com/v1/projects/${var.project_id}/services?filter=state:ENABLED&pageSize=200"

  request_headers = {
    # access_token is sensitive, so the header is redacted in plan output.
    Authorization = "Bearer ${data.google_client_config.this.access_token}"
    Accept        = "application/json"
  }
}

locals {
  expected_services = toset(var.expected_services)
  enabled_services = toset([
    for service in try(jsondecode(data.http.enabled_services.response_body).services, []) : service.config.name
  ])
}

# Compares the live set with the shared list (#100), in both directions.
check "enabled_services" {
  assert {
    condition = data.http.enabled_services.status_code == 200 && local.enabled_services == local.expected_services
    error_message = format(
      "Enabled APIs differ from the expected list (HTTP %d). Enabled but not expected: [%s]. Expected but not enabled: [%s]. Fix the project, or the list in infra/live/prod/env.hcl.",
      data.http.enabled_services.status_code,
      join(", ", sort(tolist(setsubtract(local.enabled_services, local.expected_services)))),
      join(", ", sort(tolist(setsubtract(local.expected_services, local.enabled_services)))),
    )
  }
}
