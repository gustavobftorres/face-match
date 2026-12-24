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
      partition  = "aws"
      dns_suffix = "amazonaws.com"
    }
  }

  mock_data "aws_region" {
    defaults = {
      region = "us-east-1"
    }
  }

  mock_data "aws_subnet" {
    defaults = {
      vpc_id = "vpc-0aaaaaaaaaaaaaaaa"
    }
  }

  mock_data "aws_vpc" {
    defaults = {
      id = "vpc-0ddddddddddddddd0"
    }
  }

  mock_data "aws_subnets" {
    defaults = {
      ids = ["subnet-0123456789abcdef0"]
    }
  }

  mock_data "aws_iam_openid_connect_provider" {
    defaults = {
      arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
    }
  }

  mock_resource "aws_cloudfront_distribution" {
    defaults = {
      arn            = "arn:aws:cloudfront::123456789012:distribution/E2EXAMPLE"
      domain_name    = "d111111abcdef8.cloudfront.net"
      hosted_zone_id = "Z2FDTNDATAQYW2"
    }
  }

  mock_resource "aws_s3_bucket" {
    defaults = {
      arn                         = "arn:aws:s3:::facematch-production-frontend-123456789012"
      bucket_regional_domain_name = "facematch-production-frontend-123456789012.s3.us-east-1.amazonaws.com"
    }
  }

  mock_resource "aws_ecr_repository" {
    defaults = {
      arn            = "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend"
      repository_url = "123456789012.dkr.ecr.us-east-1.amazonaws.com/facematch-production-backend"
    }
  }

  mock_resource "aws_instance" {
    defaults = {
      arn = "arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0"
    }
  }

  mock_resource "aws_eip" {
    defaults = {
      public_dns = "ec2-203-0-113-10.compute-1.amazonaws.com"
    }
  }
}

variables {
  name_prefix           = "facematch-production"
  parameter_path        = "/facematch/production/backend"
  deploy_parameter_path = "/facematch/production/deploy"
  hub_hosts             = ["d111111abcdef8.cloudfront.net"]
  app_base_domain       = "d111111abcdef8.cloudfront.net"
  google_redirect_uri   = "https://d111111abcdef8.cloudfront.net/auth/callback"
}

run "defaults" {
  command = plan

  assert {
    condition     = aws_ssm_parameter.managed["HUB_HOSTS"].value == "[\"d111111abcdef8.cloudfront.net\"]" && aws_ssm_parameter.managed["ALLOWED_ORIGINS"].value == "[]"
    error_message = "List settings must be JSON so pydantic-settings can parse them."
  }

  assert {
    condition     = aws_ssm_parameter.managed["SESSION_COOKIE_SECURE"].value == "true"
    error_message = "Production must keep secure session cookies."
  }

  assert {
    condition     = aws_ssm_parameter.secret["DATABASE_URL"].type == "SecureString" && aws_ssm_parameter.secret["DATABASE_URL"].value_wo_version == 1
    error_message = "Secret placeholders must be write-only SecureString parameters."
  }

  assert {
    condition     = !contains(keys(aws_ssm_parameter.managed), "DATABASE_ADMIN_URL") && !contains(keys(aws_ssm_parameter.secret), "DATABASE_ADMIN_URL")
    error_message = "The migration owner URL must never be provisioned for the instance."
  }

  assert {
    condition     = aws_instance.backend.metadata_options[0].http_tokens == "required"
    error_message = "IMDSv2 must be required."
  }

  assert {
    condition     = aws_instance.backend.root_block_device[0].encrypted && aws_instance.backend.root_block_device[0].volume_type == "gp3" && aws_instance.backend.root_block_device[0].volume_size == 30
    error_message = "The root volume must be 30 GB encrypted gp3."
  }

  assert {
    condition     = aws_vpc_security_group_ingress_rule.api_from_cloudfront.cidr_ipv4 == null && aws_vpc_security_group_ingress_rule.api_from_cloudfront.cidr_ipv6 == null && aws_vpc_security_group_ingress_rule.api_from_cloudfront.from_port == 8000
    error_message = "The instance only accepts the API port from the CloudFront prefix list."
  }

  assert {
    condition     = aws_ecr_repository.backend.image_tag_mutability == "IMMUTABLE" && aws_ecr_repository.backend.image_scanning_configuration[0].scan_on_push
    error_message = "The repository must use immutable tags and scan on push."
  }
}

run "default_vpc_lookup" {
  command = plan

  assert {
    condition     = length(data.aws_vpc.default) == 1 && length(data.aws_subnets.default) == 1 && length(data.aws_subnet.selected) == 0
    error_message = "Without subnet_id the default VPC and its default subnets are looked up."
  }

  assert {
    condition     = aws_instance.backend.subnet_id == "subnet-0123456789abcdef0" && aws_security_group.instance.vpc_id == "vpc-0ddddddddddddddd0"
    error_message = "The instance and its security group must land in the default VPC."
  }

  assert {
    condition     = aws_instance.backend.credit_specification[0].cpu_credits == "standard"
    error_message = "Burstable CPU must throttle by default instead of billing surplus credits."
  }

  assert {
    condition     = aws_security_group.instance.name_prefix == "facematch-production-backend-"
    error_message = "The security group must use a name prefix so it can be replaced before destroy."
  }
}

run "explicit_subnet" {
  command = plan

  variables {
    subnet_id   = "subnet-0fedcba9876543210"
    cpu_credits = "unlimited"
  }

  assert {
    condition     = length(data.aws_vpc.default) == 0 && length(data.aws_subnets.default) == 0 && length(data.aws_ec2_instance_type_offerings.selected) == 0 && length(data.aws_subnet.selected) == 1
    error_message = "With subnet_id the default VPC and subnet lookups are skipped."
  }

  assert {
    condition     = aws_instance.backend.subnet_id == "subnet-0fedcba9876543210" && aws_security_group.instance.vpc_id == "vpc-0aaaaaaaaaaaaaaaa"
    error_message = "The instance uses the given subnet and the security group lives in that subnet's VPC."
  }

  assert {
    condition     = aws_instance.backend.credit_specification[0].cpu_credits == "unlimited"
    error_message = "cpu_credits must reach the instance."
  }
}

run "rejects_unknown_cpu_credits" {
  command = plan

  variables {
    cpu_credits = "burst"
  }

  expect_failures = [var.cpu_credits]
}

run "origin_secrets_and_deploy_parameters" {
  command = plan

  assert {
    condition     = aws_ssm_parameter.origin_verify.type == "SecureString" && aws_ssm_parameter.origin_verify.name == "/facematch/production/backend/ORIGIN_VERIFY_SECRETS"
    error_message = "The accepted origin secrets are delivered to the instance as a SecureString."
  }

  assert {
    condition     = toset(keys(random_password.origin_verify)) == toset(["1"]) && random_password.origin_verify["1"].length == 48 && !random_password.origin_verify["1"].special
    error_message = "One 48-character origin secret without URL-hostile characters is generated by default."
  }

  assert {
    condition     = toset(keys(aws_ssm_parameter.deploy)) == toset(["INSTANCE_ID", "ECR_REPOSITORY_URL", "ECR_CACHE_REPOSITORY_URL", "DOCUMENT_NAME"]) && alltrue([for parameter in aws_ssm_parameter.deploy : parameter.type == "String" && startswith(parameter.name, "/facematch/production/deploy/")])
    error_message = "Deploy coordinates are published as plain parameters under the deploy path."
  }

  assert {
    condition     = !contains(keys(aws_ssm_parameter.managed), "REDIS_URL") && !contains(keys(aws_ssm_parameter.managed), "ORIGIN_VERIFY_SECRETS")
    error_message = "REDIS_URL belongs to Compose and the origin secrets are not plain parameters."
  }
}

run "build_cache_repository" {
  command = plan

  assert {
    condition     = aws_ecr_repository.build_cache.name == "facematch-production-backend-cache" && aws_ecr_repository.build_cache.image_tag_mutability == "MUTABLE" && aws_ecr_repository.backend.image_tag_mutability == "IMMUTABLE"
    error_message = "Build cache lives in its own mutable repository; released images stay immutable."
  }

  assert {
    condition     = jsondecode(aws_ecr_lifecycle_policy.build_cache.policy).rules[0].selection.tagStatus == "untagged" && jsondecode(aws_ecr_lifecycle_policy.build_cache.policy).rules[0].selection.countNumber == 1
    error_message = "Replaced cache manifests expire after one day."
  }

  assert {
    condition     = aws_ssm_parameter.deploy["ECR_CACHE_REPOSITORY_URL"].value == "123456789012.dkr.ecr.us-east-1.amazonaws.com/facematch-production-backend-cache" && output.ecr_cache_repository_arn == "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend-cache"
    error_message = "The cache repository coordinates are published for the deploy script and the deploy role."
  }
}

run "origin_secret_rotation" {
  command = plan

  variables {
    origin_secret_versions       = ["1", "2"]
    origin_secret_active_version = "2"
  }

  assert {
    condition     = toset(keys(random_password.origin_verify)) == toset(["1", "2"])
    error_message = "Both versions exist while a rotation is in progress."
  }
}

run "rejects_unknown_active_origin_secret" {
  command = plan

  variables {
    origin_secret_active_version = "9"
  }

  expect_failures = [var.origin_secret_active_version]
}

run "rejects_compose_owned_parameters" {
  command = plan

  variables {
    extra_parameters = {
      REDIS_URL = "redis://elsewhere:6379/0"
    }
  }

  expect_failures = [var.extra_parameters]
}

run "rejects_owner_url_secret" {
  command = plan

  variables {
    secret_parameter_names = ["DATABASE_ADMIN_URL"]
  }

  expect_failures = [var.secret_parameter_names]
}

run "rejects_database_url_as_plain_parameter" {
  command = plan

  variables {
    extra_parameters = {
      DATABASE_URL = "postgresql://example"
    }
  }

  expect_failures = [var.extra_parameters]
}
