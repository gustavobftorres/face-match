locals {
  managed_parameters = merge(
    {
      HUB_HOSTS             = jsonencode(var.hub_hosts)
      APP_BASE_DOMAIN       = var.app_base_domain
      ALLOWED_ORIGINS       = jsonencode(var.allowed_origins)
      SESSION_COOKIE_SECURE = "true"
      GOOGLE_REDIRECT_URI   = var.google_redirect_uri
      THUMBNAIL_CACHE_DIR   = "${var.container_data_directory}/thumbnails"
      LOCAL_STORAGE_DIR     = "${var.container_data_directory}/media"
      STORAGE_BACKEND       = "local"
    },
    var.google_client_id == null ? {} : { GOOGLE_CLIENT_ID = var.google_client_id },
    var.extra_parameters,
  )
}

resource "aws_ssm_parameter" "managed" {
  for_each = local.managed_parameters

  name  = "${var.parameter_path}/${each.key}"
  type  = "String"
  value = each.value
}

resource "aws_ssm_parameter" "secret" {
  for_each = var.secret_parameter_names

  name             = "${var.parameter_path}/${each.key}"
  type             = "SecureString"
  value_wo         = var.secret_placeholder_value
  value_wo_version = 1
}

resource "random_password" "origin_verify" {
  for_each = var.origin_secret_versions

  length  = 48
  special = false
}

locals {
  origin_verify_active = random_password.origin_verify[var.origin_secret_active_version].result
  origin_verify_accepted = concat(
    [local.origin_verify_active],
    [for version in sort(var.origin_secret_versions) : random_password.origin_verify[version].result if version != var.origin_secret_active_version],
  )
}

resource "aws_ssm_parameter" "origin_verify" {
  name  = "${var.parameter_path}/ORIGIN_VERIFY_SECRETS"
  type  = "SecureString"
  value = jsonencode(local.origin_verify_accepted)
}

resource "aws_ssm_parameter" "deploy" {
  for_each = {
    INSTANCE_ID              = aws_instance.backend.id
    ECR_REPOSITORY_URL       = aws_ecr_repository.backend.repository_url
    ECR_CACHE_REPOSITORY_URL = local.ecr_cache_repository_url
    DOCUMENT_NAME            = aws_ssm_document.deploy.name
  }

  name  = "${var.deploy_parameter_path}/${each.key}"
  type  = "String"
  value = each.value
}
