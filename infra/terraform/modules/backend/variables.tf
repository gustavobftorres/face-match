variable "name_prefix" {
  type = string
}

variable "parameter_path" {
  type = string

  validation {
    condition     = can(regex("^/[A-Za-z0-9_./-]+[^/]$", var.parameter_path))
    error_message = "parameter_path must start with a slash and must not end with one."
  }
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

  validation {
    condition     = var.swap_size_gb >= 2
    error_message = "swap_size_gb must be at least 2 so a 2 GB instance survives indexing peaks."
  }
}

variable "subnet_id" {
  type    = string
  default = null
}

variable "api_origin_port" {
  type    = number
  default = 8000
}

variable "app_directory" {
  type    = string
  default = "/opt/facematch"
}

variable "container_data_directory" {
  type    = string
  default = "/data"
}

variable "docker_compose_version" {
  type    = string
  default = "v5.8.1"
}

variable "ecr_images_to_keep" {
  type    = number
  default = 10
}

variable "hub_hosts" {
  type = list(string)
}

variable "app_base_domain" {
  type = string
}

variable "allowed_origins" {
  type    = list(string)
  default = []
}

variable "google_redirect_uri" {
  type = string
}

variable "google_client_id" {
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

variable "secret_placeholder_value" {
  type    = string
  default = "CHANGE_ME"
}

variable "extra_parameters" {
  type    = map(string)
  default = {}

  validation {
    condition     = !contains(keys(var.extra_parameters), "DATABASE_ADMIN_URL") && !contains(keys(var.extra_parameters), "DATABASE_URL")
    error_message = "Database URLs are never Terraform-managed plain parameters."
  }
}
