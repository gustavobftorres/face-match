output "site_url" {
  value = module.edge.site_url
}

output "hub_hosts" {
  value = module.edge.hub_hosts
}

output "app_base_domain" {
  value = module.edge.app_base_domain
}

output "distribution_id" {
  value = module.edge.distribution_id
}

output "distribution_domain_name" {
  value = module.edge.distribution_domain_name
}

output "frontend_bucket_name" {
  value = module.edge.frontend_bucket_name
}

output "route53_name_servers" {
  value = module.edge.name_servers
}

output "ecr_repository_url" {
  value = module.backend.ecr_repository_url
}

output "instance_id" {
  value = module.backend.instance_id
}

output "instance_public_ip" {
  value = module.backend.public_ip
}

output "api_origin_domain_name" {
  value = module.backend.origin_domain_name
}

output "app_directory" {
  value = module.backend.app_directory
}

output "backend_parameter_path" {
  value = local.backend_parameter_path
}

output "frontend_parameter_path" {
  value = local.frontend_parameter_path
}

output "database_parameter_path" {
  value = local.database_parameter_path
}

output "database_address" {
  value = module.database.address
}

output "database_port" {
  value = module.database.port
}

output "database_name" {
  value = module.database.database_name
}

output "database_master_username" {
  value = module.database.master_username
}

output "database_master_user_secret_arn" {
  value = module.database.master_user_secret_arn
}

output "migrate_role_arn" {
  value = module.ci_roles.migrate_role_arn
}

output "deploy_role_arn" {
  value = module.ci_roles.deploy_role_arn
}

output "terraform_plan_role_arn" {
  value = module.ci_roles.terraform_plan_role_arn
}

output "terraform_apply_role_arn" {
  value = module.ci_roles.terraform_apply_role_arn
}

output "deploy_parameter_path" {
  value = local.deploy_parameter_path
}

output "deploy_document_name" {
  value = module.backend.deploy_document_name
}

output "backend_secret_parameter_names" {
  value = module.backend.secret_parameter_names
}
