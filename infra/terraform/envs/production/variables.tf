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

variable "environment" {
  type    = string
  default = "production"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.environment))
    error_message = "environment must be lowercase letters, digits and hyphens."
  }
}

variable "state_bucket_name" {
  type = string
}

variable "github_repository" {
  type    = string
  default = "gustavobftorres/face-match"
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

variable "domain_name" {
  type    = string
  default = null
}

variable "create_hosted_zone" {
  type    = bool
  default = true
}

variable "instance_type" {
  type    = string
  default = "t3.small"
}

variable "cpu_credits" {
  type    = string
  default = "standard"

  validation {
    condition     = contains(["standard", "unlimited"], var.cpu_credits)
    error_message = "cpu_credits must be standard or unlimited."
  }
}

variable "root_volume_size_gb" {
  type    = number
  default = 30
}

variable "swap_size_gb" {
  type    = number
  default = 4
}

variable "subnet_id" {
  type    = string
  default = null
}

variable "api_origin_port" {
  type    = number
  default = 8000
}

variable "price_class" {
  type    = string
  default = "PriceClass_All"
}

variable "allowed_origins" {
  type    = list(string)
  default = []
}

variable "google_client_id" {
  type    = string
  default = null
}

variable "google_redirect_uri" {
  type    = string
  default = null
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_allocated_storage_gb" {
  type    = number
  default = 20
}

variable "db_max_allocated_storage_gb" {
  type    = number
  default = 50
}

variable "db_name" {
  type    = string
  default = "facematch"
}

variable "db_master_username" {
  type    = string
  default = "facematch_owner"
}

variable "db_subnet_ids" {
  type    = list(string)
  default = null
}

variable "db_backup_retention_days" {
  type    = number
  default = 7
}

variable "db_deletion_protection" {
  type    = bool
  default = true
}

variable "allow_ci_master_secret_read" {
  type    = bool
  default = false
}

variable "secret_parameter_names" {
  type    = set(string)
  default = ["DATABASE_URL"]

  validation {
    condition     = !contains(var.secret_parameter_names, "DATABASE_ADMIN_URL")
    error_message = "The migration owner URL must never be stored for the instance (AGENTS.md ADR-002)."
  }

  validation {
    condition     = !contains(var.secret_parameter_names, "GOOGLE_CLIENT_SECRET")
    error_message = "GOOGLE_CLIENT_SECRET is created automatically when google_client_id is set."
  }
}

variable "extra_backend_parameters" {
  type    = map(string)
  default = {}
}

variable "origin_secret_versions" {
  type    = set(string)
  default = ["1"]
}

variable "origin_secret_active_version" {
  type    = string
  default = "1"

  validation {
    condition     = contains(var.origin_secret_versions, var.origin_secret_active_version)
    error_message = "origin_secret_active_version must be one of origin_secret_versions."
  }
}
