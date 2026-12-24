output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}

output "terraform_plan_role_arn" {
  value = aws_iam_role.terraform_plan.arn
}

output "terraform_apply_role_arn" {
  value = aws_iam_role.terraform_apply.arn
}

output "migrate_role_arn" {
  value = aws_iam_role.migrate.arn
}
