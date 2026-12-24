output "distribution_id" {
  value = aws_cloudfront_distribution.this.id
}

output "distribution_arn" {
  value = aws_cloudfront_distribution.this.arn
}

output "distribution_domain_name" {
  value = aws_cloudfront_distribution.this.domain_name
}

output "frontend_bucket_name" {
  value = aws_s3_bucket.frontend.id
}

output "frontend_bucket_arn" {
  value = aws_s3_bucket.frontend.arn
}

output "hub_hosts" {
  value = local.hub_hosts
}

output "app_base_domain" {
  value = local.app_base_domain
}

output "site_url" {
  value = "https://${local.app_base_domain}"
}

output "parameter_path" {
  value = var.parameter_path
}

output "hosted_zone_id" {
  value = local.zone_id
}

output "name_servers" {
  value = local.has_domain && var.create_hosted_zone ? aws_route53_zone.this[0].name_servers : []
}
