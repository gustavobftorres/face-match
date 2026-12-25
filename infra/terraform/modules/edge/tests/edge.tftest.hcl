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
  name_prefix            = "facematch-production"
  parameter_path         = "/facematch/production/frontend"
  deploy_parameter_path  = "/facematch/production/deploy"
  origin_verify_secret   = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  api_origin_domain_name = "ec2-203-0-113-10.compute-1.amazonaws.com"
}

run "without_domain" {
  command = plan

  assert {
    condition     = length(aws_cloudfront_distribution.this.aliases) == 0
    error_message = "No aliases may be configured without a domain."
  }

  assert {
    condition     = aws_cloudfront_distribution.this.viewer_certificate[0].cloudfront_default_certificate
    error_message = "The default CloudFront certificate must be used without a domain."
  }

  assert {
    condition     = length(aws_acm_certificate.this) == 0 && length(aws_route53_zone.this) == 0 && length(aws_route53_record.alias) == 0 && length(aws_route53_record.certificate_validation) == 0
    error_message = "No ACM or Route 53 resources may exist without a domain."
  }

  assert {
    condition     = aws_ssm_parameter.frontend_build["VITE_HUB_HOSTS"].value == "d111111abcdef8.cloudfront.net"
    error_message = "The frontend build must treat the distribution domain as the Hub."
  }

  assert {
    condition     = one(aws_cloudfront_distribution.this.ordered_cache_behavior).path_pattern == "/api/*" && length(aws_cloudfront_distribution.this.custom_error_response) == 0
    error_message = "API paths go to the backend origin and no distribution-wide error rewriting may exist."
  }
}

run "api_origin_headers" {
  command = plan

  assert {
    condition = nonsensitive({
      for header in one([
        for origin in aws_cloudfront_distribution.this.origin : origin if origin.origin_id == "backend-api"
      ]).custom_header : header.name => header.value
      }) == {
      "X-Origin-Verify" = var.origin_verify_secret
    }
    error_message = "The API origin must receive the shared origin secret and nothing CloudFront would drop."
  }

  assert {
    condition     = one(aws_cloudfront_distribution.this.ordered_cache_behavior).viewer_protocol_policy == "redirect-to-https"
    error_message = "The API treats every verified request as HTTPS, so the API behavior must redirect HTTP viewers."
  }

  assert {
    condition = nonsensitive(length(one([
      for origin in aws_cloudfront_distribution.this.origin : origin if origin.origin_id == "frontend-s3"
    ]).custom_header)) == 0
    error_message = "The S3 origin takes no custom headers."
  }

  assert {
    condition     = toset(keys(aws_ssm_parameter.deploy)) == toset(["FRONTEND_BUCKET", "DISTRIBUTION_ID", "SITE_URL"]) && aws_ssm_parameter.deploy["SITE_URL"].value == "https://d111111abcdef8.cloudfront.net"
    error_message = "The frontend deploy coordinates are published under the deploy path."
  }
}

run "rejects_short_origin_secret" {
  command = plan

  variables {
    origin_verify_secret = "short"
  }

  expect_failures = [var.origin_verify_secret]
}

run "with_domain" {
  command = plan

  variables {
    domain_name = "example.com"
  }

  assert {
    condition     = aws_cloudfront_distribution.this.aliases == toset(["example.com", "www.example.com", "*.example.com"])
    error_message = "Apex, www and wildcard aliases are required."
  }

  assert {
    condition     = aws_cloudfront_distribution.this.viewer_certificate[0].ssl_support_method == "sni-only" && !aws_cloudfront_distribution.this.viewer_certificate[0].cloudfront_default_certificate
    error_message = "The ACM certificate must be served with SNI."
  }

  assert {
    condition     = length(aws_route53_record.alias) == 6 && length(aws_route53_zone.this) == 1 && length(data.aws_route53_zone.existing) == 0
    error_message = "A and AAAA aliases for apex, www and wildcard are required in the created zone."
  }

  assert {
    condition     = aws_acm_certificate.this[0].subject_alternative_names == toset(["*.example.com"])
    error_message = "The certificate must cover the wildcard."
  }

  assert {
    condition     = aws_ssm_parameter.frontend_build["VITE_HUB_HOSTS"].value == "example.com,www.example.com" && aws_ssm_parameter.frontend_build["VITE_APP_BASE_DOMAIN"].value == "example.com"
    error_message = "The frontend build must receive the Hub hosts and base domain."
  }
}

run "with_existing_zone" {
  command = plan

  variables {
    domain_name        = "example.com"
    create_hosted_zone = false
  }

  assert {
    condition     = length(aws_route53_zone.this) == 0 && length(data.aws_route53_zone.existing) == 1
    error_message = "An existing zone must be looked up instead of created."
  }
}

run "rejects_invalid_domain" {
  command = plan

  variables {
    domain_name = "https://Example.com"
  }

  expect_failures = [var.domain_name]
}
