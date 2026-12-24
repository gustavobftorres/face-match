variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "project" {
  type    = string
  default = "facematch"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.project))
    error_message = "project must be lowercase letters, digits and hyphens."
  }
}

variable "state_bucket_name" {
  type    = string
  default = null
}

variable "create_github_oidc_provider" {
  type    = bool
  default = true
}

variable "state_noncurrent_version_retention_days" {
  type    = number
  default = 90
}
