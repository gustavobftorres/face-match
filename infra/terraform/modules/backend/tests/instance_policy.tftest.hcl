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
    partition  = "aws"
    dns_suffix = "amazonaws.com"
  }
}

override_data {
  target = data.aws_ssm_parameter.al2023_ami
  values = {
    insecure_value = "ami-0123456789abcdef0"
  }
}

override_data {
  target = data.aws_vpc.default
  values = {
    id = "vpc-0ddddddddddddddd0"
  }
}

override_data {
  target = data.aws_ec2_instance_type_offerings.selected
  values = {
    locations = ["us-east-1a"]
  }
}

override_data {
  target = data.aws_subnets.default
  values = {
    ids = ["subnet-0123456789abcdef0"]
  }
}

override_data {
  target = data.aws_subnet.instance
  values = {
    availability_zone = "us-east-1a"
    vpc_id            = "vpc-0ddddddddddddddd0"
  }
}

override_data {
  target = data.aws_ec2_managed_prefix_list.cloudfront_origin_facing
  values = {
    id = "pl-0123456789abcdef0"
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

run "instance_identity" {
  command = plan

  assert {
    condition     = !strcontains(aws_iam_role_policy.instance.policy, "secretsmanager") && !strcontains(aws_iam_role_policy.instance.policy, "rds")
    error_message = "The instance must never reach the database master secret or the RDS API."
  }

  assert {
    condition = one([
      for statement in jsondecode(aws_iam_role_policy.instance.policy).Statement : statement if statement.Sid == "ReadOwnParameters"
      ]).Resource == [
      "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production/backend/*",
      "arn:aws:ssm:us-east-1:123456789012:parameter/facematch/production/backend",
    ]
    error_message = "The instance policy grants only its own parameter path."
  }

  assert {
    condition = one([
      for statement in jsondecode(aws_iam_role_policy.instance.policy).Statement : statement if statement.Sid == "EcrPull"
    ]).Resource == "arn:aws:ecr:us-east-1:123456789012:repository/facematch-production-backend"
    error_message = "The instance pulls only from the project repository."
  }

  assert {
    condition     = !strcontains(aws_iam_role_policy.instance.policy, "backend-cache")
    error_message = "The instance has no access to the build cache repository."
  }

  assert {
    condition     = jsondecode(aws_iam_role.instance.assume_role_policy).Statement[0].Principal.Service == "ec2.amazonaws.com"
    error_message = "Only EC2 may assume the instance role."
  }

  assert {
    condition     = aws_instance.backend.instance_type == "t3.small"
    error_message = "The default instance type is t3.small."
  }
}

run "deploy_document" {
  command = plan

  assert {
    condition     = aws_ssm_document.deploy.name == "facematch-production-deploy-backend" && aws_ssm_document.deploy.document_type == "Command"
    error_message = "The deploy document is a named Command document."
  }

  assert {
    condition     = keys(jsondecode(aws_ssm_document.deploy.content).parameters) == ["ImageTag"] && jsondecode(aws_ssm_document.deploy.content).parameters.ImageTag.allowedPattern == "^[0-9a-f]{40}$"
    error_message = "The only input is an image tag restricted to a full git SHA."
  }

  assert {
    condition     = length(regexall("\\{\\{", join("\n", jsondecode(aws_ssm_document.deploy.content).mainSteps[0].inputs.runCommand))) == 1 && endswith(jsondecode(aws_ssm_document.deploy.content).mainSteps[0].inputs.runCommand[length(jsondecode(aws_ssm_document.deploy.content).mainSteps[0].inputs.runCommand) - 1], "'/opt/facematch/remote-deploy.sh' '{{ ImageTag }}'")
    error_message = "The tag is interpolated exactly once, as the single quoted argument of the fixed script."
  }

  assert {
    condition     = strcontains(aws_ssm_document.deploy.content, base64encode(file("${path.module}/instance/compose.yaml"))) && strcontains(aws_ssm_document.deploy.content, base64encode(file("${path.module}/instance/remote-deploy.sh")))
    error_message = "The document ships the Compose file and the deploy script kept in the module."
  }

  assert {
    condition     = strcontains(local.stack_env, "FACEMATCH_IMAGE_REPOSITORY=123456789012.dkr.ecr.us-east-1.amazonaws.com/facematch-production-backend\n") && strcontains(local.stack_env, "FACEMATCH_PARAMETER_PATH=/facematch/production/backend\n") && strcontains(local.stack_env, "FACEMATCH_API_PORT=8000\n") && !strcontains(local.stack_env, "DATABASE") && !strcontains(local.stack_env, "SECRET")
    error_message = "The stack configuration carries only non-secret coordinates."
  }

  assert {
    condition     = output.deploy_document_arn == "arn:aws:ssm:us-east-1:123456789012:document/facematch-production-deploy-backend"
    error_message = "The document ARN handed to the deploy role must be known at plan time."
  }
}

run "zone_known_before_the_instance_exists" {
  command = plan

  assert {
    condition     = output.availability_zone == "us-east-1a"
    error_message = "The zone handed to the database must come from the subnet and be known at plan time, never from the instance resource."
  }

  assert {
    condition     = output.vpc_id == "vpc-0ddddddddddddddd0"
    error_message = "The VPC handed to the database must be known at plan time."
  }
}

run "rejects_small_swap" {
  command = plan

  variables {
    swap_size_gb = 1
  }

  expect_failures = [var.swap_size_gb]
}
