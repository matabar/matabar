variable "project_id" {
  type        = string
  description = "GCP project whose enabled APIs are checked."
}

variable "expected_services" {
  type        = list(string)
  description = "Every API that should be enabled on the project, and no other. The project unit enables the same list."

  validation {
    condition     = length(var.expected_services) > 0 && alltrue([for service in var.expected_services : endswith(service, ".googleapis.com")])
    error_message = "expected_services must be a non-empty list of *.googleapis.com service names."
  }
}
