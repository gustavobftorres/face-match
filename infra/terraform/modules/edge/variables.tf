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

variable "domain_name" {
  type    = string
  default = null

  validation {
    condition     = var.domain_name == null || can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.domain_name))
    error_message = "domain_name must be null or a lowercase apex domain such as example.com."
  }
}

variable "create_hosted_zone" {
  type    = bool
  default = true
}

variable "api_origin_domain_name" {
  type = string
}

variable "api_origin_port" {
  type    = number
  default = 8000
}

variable "api_path_pattern" {
  type    = string
  default = "/api/*"
}

variable "api_origin_read_timeout_seconds" {
  type    = number
  default = 60
}

variable "price_class" {
  type    = string
  default = "PriceClass_All"
}

variable "google_client_id" {
  type    = string
  default = null
}
