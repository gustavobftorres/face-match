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
  default = "t3.medium"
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
  default = 2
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

variable "secret_parameter_names" {
  type    = set(string)
  default = ["DATABASE_URL", "GOOGLE_CLIENT_SECRET"]

  validation {
    condition     = !contains(var.secret_parameter_names, "DATABASE_ADMIN_URL")
    error_message = "The migration owner URL must never be stored for the instance (AGENTS.md ADR-002)."
  }
}

variable "extra_backend_parameters" {
  type    = map(string)
  default = {}
}
