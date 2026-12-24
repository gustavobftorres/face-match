mock_provider "aws" {
  override_during = plan

  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }

  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }

  mock_data "aws_partition" {
    defaults = {
      partition = "aws"
    }
  }

  mock_data "aws_region" {
    defaults = {
      region = "us-east-1"
    }
  }

  mock_data "aws_iam_openid_connect_provider" {
    defaults = {
      arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
    }
  }
}

variables {
  name_prefix                   = "facematch-production"
  github_repository             = "example-owner/example-repo"
  frontend_bucket_arn           = "arn:aws:s3:::facematch-production-frontend-123456789012"
  distribution_arn              = "arn:aws:cloudfront::123456789012:distribution/E2EXAMPLE"
  ecr_repository_arn            = "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend"
  instance_arn                  = "arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0"
  frontend_parameter_arn_prefix = "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production/frontend"
  parameter_root_arn_prefix     = "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production"
  state_bucket_name             = "facematch-tfstate-123456789012"
  state_key                     = "envs/production/terraform.tfstate"
}

run "trust_subjects" {
  command = plan

  assert {
    condition = local.trust_subjects.terraform_plan == [
      "repo:example-owner/example-repo:ref:refs/heads/main",
      "repo:example-owner/example-repo:environment:production",
    ]
    error_message = "The plan role is assumable only from main and the protected environment."
  }

  assert {
    condition     = local.trust_subjects.terraform_apply == ["repo:example-owner/example-repo:environment:production"]
    error_message = "The apply role is assumable only from the protected environment."
  }

  assert {
    condition = local.trust_subjects.deploy == [
      "repo:example-owner/example-repo:ref:refs/heads/main",
      "repo:example-owner/example-repo:environment:production",
    ]
    error_message = "The deploy role is assumable only from main and the protected environment."
  }

  assert {
    condition     = alltrue([for subject in flatten(values(local.trust_subjects)) : !strcontains(subject, "pull_request") && !strcontains(subject, "*")])
    error_message = "No role may trust pull request or wildcard subjects."
  }
}

run "rejects_malformed_repository" {
  command = plan

  variables {
    github_repository = "example-owner"
  }

  expect_failures = [var.github_repository]
}
