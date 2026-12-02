# Read-only checks of project settings that no resource in a CI unit shows.
# A failed check is a warning in the plan, never an error, and changes nothing.

data "google_client_config" "this" {}

locals {
  expected_services = toset(var.expected_services)
}

# The enabled API set. google_project_service is not authoritative, and the
# project unit is bootstrap tier, so neither CI plans nor the daily drift plan
# would see an API enabled or disabled outside code. This check compares the
# live set with the shared list (#100). The provider has no data source that
# lists enabled services, so it calls the Service Usage API directly with the
# plan identity's token (serviceusage.services.list, planRunReader). The token
# is in the data sources, so this module must only ever be planned, never
# applied (the unit excludes apply): state would keep it.
# One page of up to 200 services; the project has 23, so no pagination.
check "enabled_services" {
  data "http" "enabled_services" {
    url = "https://serviceusage.googleapis.com/v1/projects/${var.project_id}/services?filter=state:ENABLED&pageSize=200"

    request_headers = {
      # access_token is sensitive, so the header is redacted in plan output.
      Authorization = "Bearer ${data.google_client_config.this.access_token}"
      Accept        = "application/json"
    }
  }

  assert {
    condition = (
      data.http.enabled_services.status_code == 200 &&
      toset([for service in try(jsondecode(data.http.enabled_services.response_body).services, []) : service.config.name]) == local.expected_services
    )
    error_message = format(
      "Enabled APIs differ from the expected list (HTTP %d). Enabled but not expected: [%s]. Expected but not enabled: [%s]. Fix the project, or the list in infra/live/prod/env.hcl and the project unit.",
      data.http.enabled_services.status_code,
      join(", ", sort(tolist(setsubtract(toset([for service in try(jsondecode(data.http.enabled_services.response_body).services, []) : service.config.name]), local.expected_services)))),
      join(", ", sort(tolist(setsubtract(local.expected_services, toset([for service in try(jsondecode(data.http.enabled_services.response_body).services, []) : service.config.name]))))),
    )
  }
}
