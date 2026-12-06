variable "project_id" {
  type        = string
  description = "GCP project of the database. It needs firestore.googleapis.com and firebaserules.googleapis.com."
}

variable "location_id" {
  type        = string
  description = "Firestore location of the database. It cannot change after creation."
}

variable "database_id" {
  type        = string
  description = "Id of the Firestore database. (default) is the only one Firestore's free tier covers; the runtime grant in github-wif names the same id."
  default     = "(default)"

  validation {
    condition     = can(regex("^(\\(default\\)|[a-z][a-z0-9-]{2,61}[a-z0-9])$", var.database_id))
    error_message = "database_id must be (default) or a valid Firestore database id."
  }
}

variable "ttl_fields" {
  type = list(object({
    collection = string
    field      = string
  }))
  description = "Fields with a TTL policy: Firestore deletes a document of the collection some time after the timestamp in the field has passed (usually within 24 hours)."
  default     = []

  validation {
    condition     = length(var.ttl_fields) == length(distinct(var.ttl_fields))
    error_message = "ttl_fields must not list a field twice."
  }
}
