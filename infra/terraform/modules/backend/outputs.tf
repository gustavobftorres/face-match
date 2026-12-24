output "instance_id" {
  value = aws_instance.backend.id
}

output "instance_arn" {
  value = aws_instance.backend.arn
}

output "instance_role_arn" {
  value = aws_iam_role.instance.arn
}

output "security_group_id" {
  value = aws_security_group.instance.id
}

output "vpc_id" {
  value = local.vpc_id
}

output "availability_zone" {
  value = data.aws_subnet.instance.availability_zone
}

output "public_ip" {
  value = aws_eip.backend.public_ip
}

output "origin_domain_name" {
  value = aws_eip.backend.public_dns
}

output "api_origin_port" {
  value = var.api_origin_port
}

output "ecr_repository_url" {
  value = aws_ecr_repository.backend.repository_url
}

output "ecr_repository_arn" {
  value = aws_ecr_repository.backend.arn
}

output "ecr_cache_repository_arn" {
  value = local.ecr_cache_repository_arn

  depends_on = [aws_ecr_repository.build_cache]
}

output "parameter_path" {
  value = var.parameter_path
}

output "parameter_arn_prefix" {
  value = local.parameter_arn_prefix
}

output "app_directory" {
  value = var.app_directory
}

output "host_data_directory" {
  value = local.host_data_directory
}

output "deploy_document_name" {
  value = aws_ssm_document.deploy.name
}

output "deploy_document_arn" {
  value = local.deploy_document_arn
}

output "deploy_parameter_path" {
  value = var.deploy_parameter_path
}

output "origin_verify_secret" {
  value     = local.origin_verify_active
  sensitive = true
}

output "secret_parameter_names" {
  value = sort(keys(aws_ssm_parameter.secret))
}
