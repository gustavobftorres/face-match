mock_provider "aws" {
  override_during = plan

  mock_data "aws_subnets" {
    defaults = {
      ids = ["subnet-0aaaaaaaaaaaaaaa1", "subnet-0aaaaaaaaaaaaaaa2"]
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
}

variables {
  name_prefix              = "facematch-production"
  parameter_path           = "/facematch/production/database"
  vpc_id                   = "vpc-0ddddddddddddddd0"
  client_security_group_id = "sg-0bbbbbbbbbbbbbbb0"
  availability_zone        = "us-east-1a"
}

run "defaults" {
  command = plan

  assert {
    condition     = aws_db_instance.this.engine == "postgres" && aws_db_instance.this.engine_version == "16" && aws_db_instance.this.auto_minor_version_upgrade
    error_message = "The database must be PostgreSQL 16 with automatic minor upgrades."
  }

  assert {
    condition     = aws_db_instance.this.instance_class == "db.t4g.micro" && !aws_db_instance.this.multi_az && aws_db_instance.this.availability_zone == "us-east-1a"
    error_message = "The database is a single-AZ db.t4g.micro in the backend instance's zone."
  }

  assert {
    condition     = aws_db_instance.this.allocated_storage == 20 && aws_db_instance.this.max_allocated_storage == 50 && aws_db_instance.this.storage_type == "gp3" && aws_db_instance.this.storage_encrypted
    error_message = "Storage is 20 GB encrypted gp3 with autoscaling capped at 50 GB."
  }

  assert {
    condition     = !aws_db_instance.this.publicly_accessible
    error_message = "The database must not be publicly accessible."
  }

  assert {
    condition     = aws_vpc_security_group_ingress_rule.postgres_from_backend.referenced_security_group_id == "sg-0bbbbbbbbbbbbbbb0" && aws_vpc_security_group_ingress_rule.postgres_from_backend.cidr_ipv4 == null && aws_vpc_security_group_ingress_rule.postgres_from_backend.cidr_ipv6 == null && aws_vpc_security_group_ingress_rule.postgres_from_backend.prefix_list_id == null && aws_vpc_security_group_ingress_rule.postgres_from_backend.from_port == 5432 && aws_vpc_security_group_ingress_rule.postgres_from_backend.to_port == 5432
    error_message = "Only the backend instance security group may reach port 5432."
  }

  assert {
    condition     = aws_security_group.database.vpc_id == "vpc-0ddddddddddddddd0" && aws_security_group.database.name_prefix == "facematch-production-database-"
    error_message = "The database security group lives in the backend VPC."
  }

  assert {
    condition     = aws_db_instance.this.manage_master_user_password && aws_db_instance.this.password == null && aws_db_instance.this.password_wo == null
    error_message = "The master password is generated and kept by RDS in Secrets Manager, never by Terraform."
  }

  assert {
    condition     = aws_db_instance.this.deletion_protection && !aws_db_instance.this.skip_final_snapshot && aws_db_instance.this.final_snapshot_identifier == "facematch-production-postgres-final" && !aws_db_instance.this.delete_automated_backups
    error_message = "Deletion protection and a final snapshot are required."
  }

  assert {
    condition     = aws_db_instance.this.backup_retention_period == 7 && aws_db_instance.this.copy_tags_to_snapshot
    error_message = "Automated backups are kept for seven days and snapshots inherit tags."
  }

  assert {
    condition     = !aws_db_instance.this.performance_insights_enabled && aws_db_instance.this.monitoring_interval == 0 && length(aws_db_instance.this.enabled_cloudwatch_logs_exports) == 0
    error_message = "No paid monitoring extras may be enabled."
  }

  assert {
    condition     = aws_db_parameter_group.this.family == "postgres16" && contains([for parameter in aws_db_parameter_group.this.parameter : "${parameter.name}=${parameter.value}"], "rds.force_ssl=1")
    error_message = "The parameter group must force TLS."
  }

  assert {
    condition     = aws_db_subnet_group.this.subnet_ids == toset(["subnet-0aaaaaaaaaaaaaaa1", "subnet-0aaaaaaaaaaaaaaa2"]) && length(data.aws_subnets.vpc) == 1
    error_message = "The subnet group spans the subnets of the backend VPC."
  }

  assert {
    condition     = toset(keys(aws_ssm_parameter.connection)) == toset(["HOST", "IDENTIFIER", "PORT", "NAME"]) && alltrue([for parameter in aws_ssm_parameter.connection : parameter.type == "String"])
    error_message = "Only non-secret connection facts are published as parameters."
  }

  assert {
    condition     = aws_ssm_parameter.connection["HOST"].value == "facematch-production-postgres.abcdefghijkl.us-east-1.rds.amazonaws.com" && aws_ssm_parameter.connection["PORT"].value == "5432" && aws_ssm_parameter.connection["NAME"].value == "facematch"
    error_message = "Connection parameters must describe the instance."
  }
}

run "master_secret_output" {
  command = plan

  assert {
    condition     = output.master_user_secret_arn == "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-00000000-0000-0000-0000-000000000000-AbCdEf"
    error_message = "The module must expose the ARN of the RDS-managed master secret."
  }
}

run "explicit_subnets" {
  command = plan

  variables {
    subnet_ids = ["subnet-0ccccccccccccccc1", "subnet-0ccccccccccccccc2"]
  }

  assert {
    condition     = length(data.aws_subnets.vpc) == 0 && aws_db_subnet_group.this.subnet_ids == toset(["subnet-0ccccccccccccccc1", "subnet-0ccccccccccccccc2"])
    error_message = "Explicit subnets replace the VPC lookup."
  }
}

run "rejects_single_subnet" {
  command = plan

  variables {
    subnet_ids = ["subnet-0ccccccccccccccc1"]
  }

  expect_failures = [var.subnet_ids]
}

run "rejects_runtime_role_as_master" {
  command = plan

  variables {
    master_username = "app_runtime"
  }

  expect_failures = [var.master_username]
}

run "rejects_disabled_backups" {
  command = plan

  variables {
    backup_retention_days = 0
  }

  expect_failures = [var.backup_retention_days]
}

run "rejects_other_major_version" {
  command = plan

  variables {
    engine_version = "17"
  }

  expect_failures = [var.engine_version]
}
