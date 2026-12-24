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

variable "vpc_id" {
  type = string
}

variable "subnet_ids" {
  type    = list(string)
  default = null

  validation {
    condition     = var.subnet_ids == null || length(coalesce(var.subnet_ids, [])) >= 2
    error_message = "subnet_ids must list at least two subnets in different availability zones."
  }
}

variable "client_security_group_id" {
  type = string
}

variable "availability_zone" {
  type    = string
  default = null
}

variable "engine_version" {
  type    = string
  default = "16"

  validation {
    condition     = can(regex("^16(\\.[0-9]+)?$", var.engine_version))
    error_message = "engine_version must stay on PostgreSQL 16 to match the parameter group family and CI."
  }
}

variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "allocated_storage_gb" {
  type    = number
  default = 20
}

variable "max_allocated_storage_gb" {
  type    = number
  default = 50
}

variable "database_name" {
  type    = string
  default = "facematch"

  validation {
    condition     = can(regex("^[a-z][a-z0-9_]{0,62}$", var.database_name))
    error_message = "database_name must be a lowercase PostgreSQL identifier."
  }
}

variable "master_username" {
  type    = string
  default = "facematch_owner"

  validation {
    condition     = can(regex("^[a-z][a-z0-9_]{0,62}$", var.master_username)) && !contains(["app_runtime", "rdsadmin", "admin"], var.master_username)
    error_message = "master_username must be a lowercase identifier and must not be the runtime role or a reserved name."
  }
}

variable "backup_retention_days" {
  type    = number
  default = 7

  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 35
    error_message = "Automated backups must stay enabled (1 to 35 days)."
  }
}

variable "backup_window" {
  type    = string
  default = "07:00-08:00"
}

variable "maintenance_window" {
  type    = string
  default = "sun:08:30-sun:09:30"
}

variable "deletion_protection" {
  type    = bool
  default = true
}
