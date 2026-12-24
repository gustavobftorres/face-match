mock_provider "aws" {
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

run "active_secret_first_and_all_versions_accepted" {
  command = apply

  variables {
    origin_secret_versions       = ["1", "2"]
    origin_secret_active_version = "2"
  }

  assert {
    condition     = nonsensitive(output.origin_verify_secret) == nonsensitive(random_password.origin_verify["2"].result)
    error_message = "CloudFront sends the active version of the origin secret."
  }

  assert {
    condition     = nonsensitive(random_password.origin_verify["1"].result) != nonsensitive(random_password.origin_verify["2"].result)
    error_message = "Each version is an independent secret."
  }

  assert {
    condition     = jsondecode(nonsensitive(aws_ssm_parameter.origin_verify.value)) == [nonsensitive(random_password.origin_verify["2"].result), nonsensitive(random_password.origin_verify["1"].result)]
    error_message = "The instance parameter holds every accepted version, the active one first."
  }
}

run "retired_version_is_no_longer_accepted" {
  command = apply

  variables {
    origin_secret_versions       = ["2"]
    origin_secret_active_version = "2"
  }

  assert {
    condition     = jsondecode(nonsensitive(aws_ssm_parameter.origin_verify.value)) == [nonsensitive(output.origin_verify_secret)]
    error_message = "After the rotation only the active secret is accepted."
  }
}
