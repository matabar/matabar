variable "project_id" {
  type        = string
  description = "GCP project that owns the service. Also the namespace of the mapping."
}

variable "location" {
  type        = string
  description = "Region of the Cloud Run service. Domain mappings are supported only in some regions (europe-west4 is one)."
}

variable "domain" {
  type        = string
  description = "Domain name to map, for example home.matabar.online. The identity applying this module must be a verified owner of the base domain (Search Console)."
}

variable "service_name" {
  type        = string
  description = "Cloud Run service the domain routes to."
}
