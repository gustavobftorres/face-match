variable "name_prefix" {
  type = string
}

variable "github_subject_prefix" {
  type = string

  validation {
    condition     = can(regex("^repo:[A-Za-z0-9_.-]+(@[0-9]+)?/[A-Za-z0-9_.-]+(@[0-9]+)?$", var.github_subject_prefix))
    error_message = "github_subject_prefix must be the repository's OIDC sub_claim_prefix, such as repo:owner@1234/name@5678 (or repo:owner/name for repositories without immutable subjects)."
  }
}

variable "github_environment" {
  type    = string
  default = "production"
}

variable "deploy_branch" {
  type    = string
  default = "main"
}

variable "frontend_bucket_arn" {
  type = string
}

variable "distribution_arn" {
  type = string
}

variable "ecr_repository_arn" {
  type = string
}

variable "ecr_cache_repository_arn" {
  type = string
}

variable "instance_arn" {
  type = string
}

variable "frontend_parameter_arn_prefix" {
  type = string
}

variable "parameter_root_arn_prefix" {
  type = string
}

variable "deploy_parameter_arn_prefix" {
  type = string
}

variable "deploy_document_arn" {
  type = string
}

variable "database_parameter_arn_prefix" {
  type = string
}

variable "master_user_secret_arn" {
  type = string
}

variable "allow_ci_master_secret_read" {
  type    = bool
  default = false
}

variable "state_bucket_name" {
  type = string
}

variable "state_key" {
  type = string
}
