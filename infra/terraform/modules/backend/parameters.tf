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
