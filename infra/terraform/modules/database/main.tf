data "aws_subnets" "vpc" {
  count = var.subnet_ids == null ? 1 : 0

  filter {
    name   = "vpc-id"
    values = [var.vpc_id]
  }
}

locals {
  subnet_ids = var.subnet_ids == null ? data.aws_subnets.vpc[0].ids : var.subnet_ids
  port       = 5432
}

resource "aws_db_subnet_group" "this" {
  name_prefix = "${var.name_prefix}-"
  description = "Subnets available to the Face Match database"
  subnet_ids  = local.subnet_ids

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_security_group" "database" {
  name_prefix = "${var.name_prefix}-database-"
  description = "Face Match database: PostgreSQL from the backend instance only"
  vpc_id      = var.vpc_id

  tags = {
    Name = "${var.name_prefix}-database"
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "postgres_from_backend" {
  security_group_id            = aws_security_group.database.id
  description                  = "PostgreSQL from the backend instance security group"
  ip_protocol                  = "tcp"
  from_port                    = local.port
  to_port                      = local.port
  referenced_security_group_id = var.client_security_group_id
}

resource "aws_db_parameter_group" "this" {
  name_prefix = "${var.name_prefix}-postgres16-"
  family      = "postgres16"
  description = "Face Match PostgreSQL 16 with TLS required"

  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot"
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_db_instance" "this" {
  identifier = "${var.name_prefix}-postgres"

  engine                     = "postgres"
  engine_version             = var.engine_version
  auto_minor_version_upgrade = true
  instance_class             = var.instance_class
  parameter_group_name       = aws_db_parameter_group.this.name

  allocated_storage     = var.allocated_storage_gb
  max_allocated_storage = var.max_allocated_storage_gb
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name                     = var.database_name
  username                    = var.master_username
  manage_master_user_password = true
  port                        = local.port

  multi_az               = false
  availability_zone      = var.availability_zone
  publicly_accessible    = false
  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.database.id]

  backup_retention_period   = var.backup_retention_days
  backup_window             = var.backup_window
  maintenance_window        = var.maintenance_window
  copy_tags_to_snapshot     = true
  deletion_protection       = var.deletion_protection
  skip_final_snapshot       = false
  final_snapshot_identifier = "${var.name_prefix}-postgres-final"
  delete_automated_backups  = false

  performance_insights_enabled    = false
  monitoring_interval             = 0
  enabled_cloudwatch_logs_exports = []
  apply_immediately               = false

  lifecycle {
    ignore_changes = [availability_zone]
  }
}

resource "aws_ssm_parameter" "connection" {
  for_each = {
    HOST       = aws_db_instance.this.address
    IDENTIFIER = aws_db_instance.this.identifier
    PORT       = tostring(local.port)
    NAME       = var.database_name
  }

  name  = "${var.parameter_path}/${each.key}"
  type  = "String"
  value = each.value
}
