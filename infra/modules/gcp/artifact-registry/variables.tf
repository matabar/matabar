variable "project_id" {
  type        = string
  description = "GCP project that owns the repository."
}

variable "location" {
  type        = string
  description = "Region of the repository. Keep it in the region of the Cloud Run service that pulls from it."
}

variable "repository_id" {
  type        = string
  description = "Repository id."
}

variable "description" {
  type        = string
  description = "Repository description."
  default     = "Container images"
}

variable "writer_members" {
  type        = list(string)
  description = "IAM members (for example serviceAccount:...) that may push images. Reading is covered by the Cloud Run service agent in the same project."
  default     = []
}

variable "keep_count" {
  type        = number
  description = "Number of most recent image versions to keep regardless of age."
  default     = 10
}

variable "delete_older_than_days" {
  type        = number
  description = "Delete image versions older than this many days, except the most recent keep_count."
  default     = 30
}

variable "labels" {
  type        = map(string)
  description = "Labels applied to the repository."
  default     = {}
}
