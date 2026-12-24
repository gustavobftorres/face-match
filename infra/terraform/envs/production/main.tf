locals {
  name_prefix             = "${var.project}-${var.environment}"
  parameter_root          = "/${var.project}/${var.environment}"
  backend_parameter_path  = "${local.parameter_root}/backend"
  frontend_parameter_path = "${local.parameter_root}/frontend"
  database_parameter_path = "${local.parameter_root}/database"
  deploy_parameter_path   = "${local.parameter_root}/deploy"
  state_key               = "envs/production/terraform.tfstate"
}

data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  parameter_root_arn_prefix = "arn:${data.aws_partition.current.partition}:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter${local.parameter_root}"
}

module "backend" {
  source = "../../modules/backend"

  name_prefix            = local.name_prefix
  parameter_path         = local.backend_parameter_path
  deploy_parameter_path  = local.deploy_parameter_path
  instance_type          = var.instance_type
  cpu_credits            = var.cpu_credits
  root_volume_size_gb    = var.root_volume_size_gb
  swap_size_gb           = var.swap_size_gb
  subnet_id              = var.subnet_id
  api_origin_port        = var.api_origin_port
  hub_hosts              = module.edge.hub_hosts
  app_base_domain        = module.edge.app_base_domain
  allowed_origins        = var.allowed_origins
  google_client_id       = var.google_client_id
  google_redirect_uri    = coalesce(var.google_redirect_uri, "${module.edge.site_url}/auth/callback")
  secret_parameter_names = setunion(var.secret_parameter_names, var.google_client_id == null ? [] : ["GOOGLE_CLIENT_SECRET"])
  extra_parameters       = var.extra_backend_parameters

  origin_secret_versions       = var.origin_secret_versions
  origin_secret_active_version = var.origin_secret_active_version
}

module "database" {
  source = "../../modules/database"

  name_prefix              = local.name_prefix
  parameter_path           = local.database_parameter_path
  vpc_id                   = module.backend.vpc_id
  subnet_ids               = var.db_subnet_ids
  client_security_group_id = module.backend.security_group_id
  availability_zone        = module.backend.availability_zone
  instance_class           = var.db_instance_class
  allocated_storage_gb     = var.db_allocated_storage_gb
  max_allocated_storage_gb = var.db_max_allocated_storage_gb
  database_name            = var.db_name
  master_username          = var.db_master_username
  backup_retention_days    = var.db_backup_retention_days
  deletion_protection      = var.db_deletion_protection
}

module "edge" {
  source = "../../modules/edge"

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  name_prefix            = local.name_prefix
  parameter_path         = local.frontend_parameter_path
  deploy_parameter_path  = local.deploy_parameter_path
  origin_verify_secret   = module.backend.origin_verify_secret
  domain_name            = var.domain_name
  create_hosted_zone     = var.create_hosted_zone
  api_origin_domain_name = module.backend.origin_domain_name
  api_origin_port        = module.backend.api_origin_port
  price_class            = var.price_class
  google_client_id       = var.google_client_id
}

module "ci_roles" {
  source = "../../modules/ci-roles"

  name_prefix                   = local.name_prefix
  github_subject_prefix         = var.github_subject_prefix
  github_environment            = var.github_environment
  deploy_branch                 = var.deploy_branch
  frontend_bucket_arn           = module.edge.frontend_bucket_arn
  distribution_arn              = module.edge.distribution_arn
  ecr_repository_arn            = module.backend.ecr_repository_arn
  ecr_cache_repository_arn      = module.backend.ecr_cache_repository_arn
  instance_arn                  = module.backend.instance_arn
  frontend_parameter_arn_prefix = "${local.parameter_root_arn_prefix}/frontend"
  database_parameter_arn_prefix = "${local.parameter_root_arn_prefix}/database"
  deploy_parameter_arn_prefix   = "${local.parameter_root_arn_prefix}/deploy"
  deploy_document_arn           = module.backend.deploy_document_arn
  master_user_secret_arn        = module.database.master_user_secret_arn
  allow_ci_master_secret_read   = var.allow_ci_master_secret_read
  parameter_root_arn_prefix     = local.parameter_root_arn_prefix
  state_bucket_name             = var.state_bucket_name
  state_key                     = local.state_key
}
