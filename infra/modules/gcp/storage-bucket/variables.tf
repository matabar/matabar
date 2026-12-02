variable "name" {
  type        = string
  description = "Globally unique bucket name."
}

variable "project_id" {
  type        = string
  description = "GCP project that owns the bucket."
}

variable "location" {
  type        = string
  description = "Bucket location. Use a region such as europe-west3."
}

variable "force_destroy" {
  type        = bool
  description = "Delete objects on bucket destroy. The state bucket also sets prevent_destroy."
  default     = false
}

variable "version_retention_count" {
  type        = number
  description = "Keep this many noncurrent object versions; 0 disables pruning."
  default     = 10
}

variable "noncurrent_version_retention_days" {
  type        = number
  description = "Delete noncurrent object versions this many days after they became noncurrent; 0 disables the rule."
  default     = 0

  validation {
    condition     = var.noncurrent_version_retention_days >= 0
    error_message = "noncurrent_version_retention_days must be 0 or more."
  }
}
