output "instance_identifier" {
  value = aws_db_instance.this.identifier
}

output "instance_arn" {
  value = aws_db_instance.this.arn
}

output "address" {
  value = aws_db_instance.this.address
}

output "port" {
  value = local.port
}

output "database_name" {
  value = var.database_name
}

output "master_username" {
  value = var.master_username
}

output "master_user_secret_arn" {
  value = one(aws_db_instance.this.master_user_secret[*].secret_arn)
}

output "security_group_id" {
  value = aws_security_group.database.id
}

output "parameter_path" {
  value = var.parameter_path
}
