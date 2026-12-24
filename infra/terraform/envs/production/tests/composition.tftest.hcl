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

  mock_resource "aws_db_instance" {
    defaults = {
      address = "facematch-production-postgres.abcdefghijkl.us-east-1.rds.amazonaws.com"
      master_user_secret = [{
        kms_key_id    = "arn:aws:kms:us-east-1:123456789012:key/00000000-0000-0000-0000-000000000000"
        secret_arn    = "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-00000000-0000-0000-0000-000000000000-AbCdEf"
        secret_status = "active"
      }]
    }
  }

  mock_resource "aws_eip" {
    defaults = {
      public_dns = "ec2-203-0-113-10.compute-1.amazonaws.com"
    }
  }
}

mock_provider "aws" {
  alias           = "us_east_1"
  override_during = plan

  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
      domain_validation_options = [
        {
          domain_name           = "example.com"
          resource_record_name  = "_token.example.com."
          resource_record_type  = "CNAME"
          resource_record_value = "_value.acm-validations.aws."
        },
        {
          domain_name           = "*.example.com"
          resource_record_name  = "_token.example.com."
          resource_record_type  = "CNAME"
          resource_record_value = "_value.acm-validations.aws."
        },
      ]
    }
  }

  mock_resource "aws_acm_certificate_validation" {
    defaults = {
      certificate_arn = "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
    }
  }
}

variables {
  state_bucket_name     = "facematch-tfstate-123456789012"
  github_subject_prefix = "repo:example-owner@1001/example-repo@2002"
}

run "without_domain" {
  command = plan

  assert {
    condition     = output.backend_secret_parameter_names == tolist(["DATABASE_URL"])
    error_message = "Without Google sign-in only the runtime database URL is a placeholder secret."
  }

  assert {
    condition     = output.hub_hosts == tolist(["d111111abcdef8.cloudfront.net"])
    error_message = "The Hub must answer on the distribution domain while no domain is configured."
  }

  assert {
    condition     = output.app_base_domain == "d111111abcdef8.cloudfront.net"
    error_message = "The base domain must fall back to the distribution domain."
  }

  assert {
    condition     = output.site_url == "https://d111111abcdef8.cloudfront.net"
    error_message = "The public origin must be the distribution domain over HTTPS."
  }

  assert {
    condition     = length(output.route53_name_servers) == 0
    error_message = "No hosted zone may be reported without a domain."
  }

  assert {
    condition     = output.backend_parameter_path == "/facematch/production/backend" && output.frontend_parameter_path == "/facematch/production/frontend" && output.database_parameter_path == "/facematch/production/database" && output.deploy_parameter_path == "/facematch/production/deploy"
    error_message = "Parameter paths must derive from project and environment."
  }

  assert {
    condition     = output.database_address == "facematch-production-postgres.abcdefghijkl.us-east-1.rds.amazonaws.com" && output.database_port == 5432 && output.database_name == "facematch" && output.database_master_username == "facematch_owner"
    error_message = "The database connection facts must be exposed for the operator."
  }

  assert {
    condition     = output.database_master_user_secret_arn == "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-00000000-0000-0000-0000-000000000000-AbCdEf"
    error_message = "The master secret ARN must be exposed for the operator."
  }
}

run "deploy_document_is_wired" {
  command = plan

  assert {
    condition     = output.deploy_document_name == "facematch-production-deploy-backend"
    error_message = "The deploy document name must be exposed for the deploy scripts."
  }
}

run "rejects_unknown_active_origin_secret" {
  command = plan

  variables {
    origin_secret_versions       = ["1", "2"]
    origin_secret_active_version = "3"
  }

  expect_failures = [var.origin_secret_active_version]
}

run "with_domain" {
  command = plan

  variables {
    domain_name = "example.com"
  }

  assert {
    condition     = output.hub_hosts == tolist(["example.com", "www.example.com"])
    error_message = "The Hub must answer on the apex and www hosts."
  }

  assert {
    condition     = output.app_base_domain == "example.com"
    error_message = "The base domain must be the configured domain."
  }

  assert {
    condition     = output.database_address == "facematch-production-postgres.abcdefghijkl.us-east-1.rds.amazonaws.com"
    error_message = "The database is planned regardless of the domain."
  }
}

run "with_existing_zone" {
  command = plan

  variables {
    domain_name        = "example.com"
    create_hosted_zone = false
  }

  assert {
    condition     = length(output.route53_name_servers) == 0
    error_message = "Name servers are only reported for a zone created here."
  }
}

run "google_secret_follows_google_client_id" {
  command = plan

  variables {
    google_client_id = "1234567890-example.apps.googleusercontent.com"
  }

  assert {
    condition     = output.backend_secret_parameter_names == tolist(["DATABASE_URL", "GOOGLE_CLIENT_SECRET"])
    error_message = "The Google client secret placeholder exists when Google sign-in is configured."
  }
}

run "rejects_explicit_google_secret" {
  command = plan

  variables {
    secret_parameter_names = ["DATABASE_URL", "GOOGLE_CLIENT_SECRET"]
  }

  expect_failures = [var.secret_parameter_names]
}

run "rejects_owner_url_on_instance" {
  command = plan

  variables {
    secret_parameter_names = ["DATABASE_URL", "DATABASE_ADMIN_URL"]
  }

  expect_failures = [var.secret_parameter_names]
}

run "rejects_subject_prefix_without_repo_scheme" {
  command = plan

  variables {
    github_subject_prefix = "gustavobftorres/face-match"
  }

  expect_failures = [var.github_subject_prefix]
}
