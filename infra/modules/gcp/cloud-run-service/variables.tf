variable "project_id" {
  type        = string
  description = "GCP project that owns the service."
}

variable "location" {
  type        = string
  description = "Region of the service."
}

variable "name" {
  type        = string
  description = "Cloud Run service name."
}

variable "service_account_email" {
  type        = string
  description = "Runtime service account of the service. It must exist, and the identity applying this module must be allowed to act as it."
}

variable "placeholder_image" {
  type        = string
  description = "Image of the first revision. The deploy workflow sets the image of every later revision; this module ignores image changes."
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "container_port" {
  type        = number
  description = "Port the container listens on."
  default     = 8080
}

variable "cpu" {
  type        = string
  description = "CPU limit of the container."
  default     = "1"
}

variable "memory" {
  type        = string
  description = "Memory limit of the container."
  default     = "512Mi"
}

variable "max_instances" {
  type        = number
  description = "Upper bound on instances; the service scales to zero when idle."
  default     = 2
}

variable "public" {
  type        = bool
  description = "Allow unauthenticated invocations. Intended for the public website."
  default     = false
}

variable "developer_members" {
  type        = list(string)
  description = "IAM members that may deploy revisions of this service (roles/run.developer on the service only)."
  default     = []
}

variable "labels" {
  type        = map(string)
  description = "Labels applied to the service."
  default     = {}
}
