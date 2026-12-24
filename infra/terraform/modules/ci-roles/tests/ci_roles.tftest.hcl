provider "aws" {
  region                      = "us-east-1"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_requesting_account_id  = true
  skip_metadata_api_check     = true
  skip_region_validation      = true
}

override_data {
  target = data.aws_caller_identity.current
  values = {
    account_id = "123456789012"
  }
}

override_data {
  target = data.aws_region.current
  values = {
    region = "us-east-1"
  }
}

override_data {
  target = data.aws_partition.current
  values = {
    partition = "aws"
  }
}

override_data {
  target = data.aws_iam_openid_connect_provider.github
  values = {
    arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
  }
}

variables {
  name_prefix                   = "facematch-production"
  github_subject_prefix         = "repo:example-owner@1001/example-repo@2002"
  frontend_bucket_arn           = "arn:aws:s3:::facematch-production-frontend-123456789012"
  distribution_arn              = "arn:aws:cloudfront::123456789012:distribution/E2EXAMPLE"
  ecr_repository_arn            = "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend"
  ecr_cache_repository_arn      = "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend-cache"
  instance_arn                  = "arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0"
  frontend_parameter_arn_prefix = "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production/frontend"
  database_parameter_arn_prefix = "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production/database"
  deploy_parameter_arn_prefix   = "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production/deploy"
  deploy_document_arn           = "arn:aws:ssm:us-east-1:123456789012:document/facematch-production-deploy-backend"
  parameter_root_arn_prefix     = "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production"
  master_user_secret_arn        = "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-00000000-0000-0000-0000-000000000000-AbCdEf"
  state_bucket_name             = "facematch-tfstate-123456789012"
  state_key                     = "envs/production/terraform.tfstate"
}

run "trust_subjects" {
  command = plan

  assert {
    condition     = jsondecode(aws_iam_role.terraform_plan.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == "repo:example-owner@1001/example-repo@2002:environment:production"
    error_message = "The plan role is assumable only from the protected environment."
  }

  assert {
    condition = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == [
      "repo:example-owner@1001/example-repo@2002:ref:refs/heads/main",
      "repo:example-owner@1001/example-repo@2002:environment:production",
    ]
    error_message = "The deploy role is assumable only from main and the protected environment."
  }

  assert {
    condition     = jsondecode(aws_iam_role.terraform_apply.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == "repo:example-owner@1001/example-repo@2002:environment:production"
    error_message = "The apply role is assumable only from the protected environment."
  }

  assert {
    condition     = jsondecode(aws_iam_role.migrate.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == "repo:example-owner@1001/example-repo@2002:environment:production"
    error_message = "The migrate role is assumable only from the protected environment."
  }

  assert {
    condition = alltrue([
      for role in [aws_iam_role.deploy, aws_iam_role.terraform_plan, aws_iam_role.terraform_apply, aws_iam_role.migrate] :
      !strcontains(role.assume_role_policy, "pull_request") && !strcontains(role.assume_role_policy, "*") && jsondecode(role.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:aud"] == "sts.amazonaws.com"
    ])
    error_message = "No role may trust pull request or wildcard subjects, and every role requires the STS audience."
  }
}

run "deploy_role_runs_only_the_deploy_document" {
  command = plan

  assert {
    condition = one([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : statement if contains(flatten([statement.Action]), "ssm:SendCommand")
      ]).Resource == [
      "arn:aws:ssm:us-east-1:123456789012:document/facematch-production-deploy-backend",
      "arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0",
    ]
    error_message = "SendCommand is limited to the fixed deploy document on the backend instance."
  }

  assert {
    condition = one([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : statement if contains(flatten([statement.Action]), "ssm:GetDocument")
    ]).Resource == "arn:aws:ssm:us-east-1:123456789012:document/facematch-production-deploy-backend"
    error_message = "The deploy role reads only its own deploy document, to detect instance files that were not applied."
  }

  assert {
    condition = toset(one([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : statement if statement.Sid == "PushBackendImage"
      ]).Resource) == toset([
      "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend",
      "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend-cache",
    ])
    error_message = "The deploy role pushes only to the image repository and to its own build cache repository."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.migrate.policy, "ecr:") && !strcontains(aws_iam_role_policy.terraform_plan.policy, "ecr:PutImage")
    error_message = "Only the deploy and apply roles can write to the build cache."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.deploy.policy, "AWS-RunShellScript") && !strcontains(aws_iam_role_policy.deploy.policy, "document/*") && !strcontains(aws_iam_role_policy.deploy.policy, "ssm:CreateDocument") && !strcontains(aws_iam_role_policy.deploy.policy, "ssm:UpdateDocument")
    error_message = "The deploy role can neither run arbitrary shell nor change the deploy document."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.deploy.policy, "parameter/facematch/production/backend") && !strcontains(aws_iam_role_policy.deploy.policy, "parameter/facematch/production\"")
    error_message = "The deploy role reads only the frontend build and deploy parameters, never the backend secrets."
  }
}

run "migrate_role_without_secret_read" {
  command = plan

  assert {
    condition     = !strcontains(aws_iam_role_policy.migrate.policy, "secretsmanager")
    error_message = "By default the pipeline cannot read the database master secret."
  }

  assert {
    condition = one([
      for statement in jsondecode(aws_iam_role_policy.migrate.policy).Statement : statement if statement.Sid == "ForwardPortThroughBackendInstance"
      ]).Resource == [
      "arn:aws:ssm:us-east-1::document/AWS-StartPortForwardingSessionToRemoteHost",
      "arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0",
    ]
    error_message = "Sessions are limited to the backend instance and the remote-host port forwarding document."
  }

  assert {
    condition = one([
      for statement in jsondecode(aws_iam_role_policy.migrate.policy).Statement : statement if statement.Sid == "ManageOwnSessions"
    ]).Condition.StringEquals["ssm:resourceTag/aws:ssmmessages:session-id"] == "$${aws:userid}"
    error_message = "Sessions can only be resumed or ended by the caller that started them."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.migrate.policy, "ssm:SendCommand") && !strcontains(aws_iam_role_policy.migrate.policy, "SSM-SessionManagerRunShell")
    error_message = "The migrate role gets no shell on the instance."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.deploy.policy, "secretsmanager") && !strcontains(aws_iam_role_policy.deploy.policy, "ssm:StartSession") && !strcontains(aws_iam_role_policy.terraform_plan.policy, "secretsmanager")
    error_message = "Roles assumable from main never reach the master secret or open sessions."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.terraform_apply.policy, "secretsmanager:GetSecretValue")
    error_message = "The apply role manages the secret's lifecycle without reading its value."
  }
}

run "migrate_role_with_secret_read" {
  command = plan

  variables {
    allow_ci_master_secret_read = true
  }

  assert {
    condition = one([
      for statement in jsondecode(aws_iam_role_policy.migrate.policy).Statement : statement if statement.Sid == "ReadDatabaseMasterSecret"
    ]).Resource == "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-00000000-0000-0000-0000-000000000000-AbCdEf"
    error_message = "When enabled, the migrate role reads only this database's master secret."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.deploy.policy, "secretsmanager")
    error_message = "Enabling pipeline migrations must not widen the deploy role."
  }
}

run "classic_subject_prefix" {
  command = plan

  variables {
    github_subject_prefix = "repo:example-owner/example-repo"
  }

  assert {
    condition     = jsondecode(aws_iam_role.terraform_apply.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == "repo:example-owner/example-repo:environment:production"
    error_message = "Repositories without immutable subjects keep the classic prefix."
  }
}

run "rejects_malformed_subject_prefix" {
  command = plan

  variables {
    github_subject_prefix = "example-owner/example-repo"
  }

  expect_failures = [var.github_subject_prefix]
}

run "rejects_wildcard_subject_prefix" {
  command = plan

  variables {
    github_subject_prefix = "repo:example-owner/*"
  }

  expect_failures = [var.github_subject_prefix]
}
