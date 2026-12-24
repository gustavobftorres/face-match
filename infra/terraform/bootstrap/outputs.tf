output "state_bucket_name" {
  value = aws_s3_bucket.state.id
}

output "state_bucket_region" {
  value = var.aws_region
}

output "github_oidc_provider_arn" {
  value = var.create_github_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : data.aws_iam_openid_connect_provider.github[0].arn
}

output "backend_init_command" {
  value = "terraform init -backend-config=\"bucket=${aws_s3_bucket.state.id}\" -backend-config=\"region=${var.aws_region}\""
}
