data "aws_caller_identity" "current" {}

data "aws_region" "current" {}

data "aws_partition" "current" {}

data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

locals {
  partition         = data.aws_partition.current.partition
  account_id        = data.aws_caller_identity.current.account_id
  region            = data.aws_region.current.region
  environment_claim = "${var.github_subject_prefix}:environment:${var.github_environment}"
  branch_claim      = "${var.github_subject_prefix}:ref:refs/heads/${var.deploy_branch}"
  state_bucket_arn  = "arn:${local.partition}:s3:::${var.state_bucket_name}"
  state_object_arn  = "${local.state_bucket_arn}/${var.state_key}"
  state_lock_arn    = "${local.state_bucket_arn}/${var.state_key}.tflock"
  iam_arn_prefix    = "arn:${local.partition}:iam::${local.account_id}"

  trust_subjects = {
    deploy          = [local.branch_claim, local.environment_claim]
    terraform_plan  = [local.environment_claim]
    terraform_apply = [local.environment_claim]
    migrate         = [local.environment_claim]
  }
}

data "aws_iam_policy_document" "trust" {
  for_each = local.trust_subjects

  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [data.aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = each.value
    }
  }
}

resource "aws_iam_role" "deploy" {
  name                 = "${var.name_prefix}-github-deploy"
  assume_role_policy   = data.aws_iam_policy_document.trust["deploy"].json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "deploy" {
  statement {
    sid       = "ListFrontendBucket"
    actions   = ["s3:ListBucket", "s3:GetBucketLocation"]
    resources = [var.frontend_bucket_arn]
  }

  statement {
    sid       = "SyncFrontendObjects"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${var.frontend_bucket_arn}/*"]
  }

  statement {
    sid       = "InvalidateDistribution"
    actions   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation", "cloudfront:GetDistribution"]
    resources = [var.distribution_arn]
  }

  statement {
    sid       = "EcrAuthorization"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "PushBackendImage"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:GetDownloadUrlForLayer",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [var.ecr_repository_arn, var.ecr_cache_repository_arn]
  }

  statement {
    sid     = "RunDeployDocumentOnBackendInstance"
    actions = ["ssm:SendCommand"]
    resources = [
      var.instance_arn,
      var.deploy_document_arn,
    ]
  }

  statement {
    sid       = "ReadDeployDocument"
    actions   = ["ssm:GetDocument"]
    resources = [var.deploy_document_arn]
  }

  statement {
    sid = "ReadCommandResults"
    actions = [
      "ssm:GetCommandInvocation",
      "ssm:ListCommandInvocations",
      "ssm:ListCommands",
    ]
    resources = ["*"]
  }

  statement {
    sid = "ReadFrontendBuildAndDeployParameters"
    actions = [
      "ssm:GetParameter",
      "ssm:GetParameters",
      "ssm:GetParametersByPath",
    ]
    resources = [
      var.frontend_parameter_arn_prefix,
      "${var.frontend_parameter_arn_prefix}/*",
      var.deploy_parameter_arn_prefix,
      "${var.deploy_parameter_arn_prefix}/*",
    ]
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "${var.name_prefix}-github-deploy"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}

resource "aws_iam_role" "terraform_plan" {
  name                 = "${var.name_prefix}-github-terraform-plan"
  assume_role_policy   = data.aws_iam_policy_document.trust["terraform_plan"].json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "terraform_plan" {
  statement {
    sid       = "ReadStateBucket"
    actions   = ["s3:ListBucket", "s3:GetBucketLocation"]
    resources = [local.state_bucket_arn]
  }

  statement {
    sid       = "ReadState"
    actions   = ["s3:GetObject"]
    resources = [local.state_object_arn]
  }

  statement {
    sid       = "LockState"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = [local.state_lock_arn]
  }

  statement {
    sid = "DescribeManagedServices"
    actions = [
      "acm:DescribeCertificate",
      "acm:GetCertificate",
      "acm:ListCertificates",
      "acm:ListTagsForCertificate",
      "cloudfront:Describe*",
      "cloudfront:Get*",
      "cloudfront:List*",
      "ec2:Describe*",
      "ec2:GetManagedPrefixListEntries",
      "ecr:Describe*",
      "ecr:GetLifecyclePolicy",
      "ecr:GetRepositoryPolicy",
      "ecr:ListTagsForResource",
      "rds:Describe*",
      "rds:ListTagsForResource",
      "iam:GetInstanceProfile",
      "iam:GetOpenIDConnectProvider",
      "iam:GetPolicy",
      "iam:GetPolicyVersion",
      "iam:GetRole",
      "iam:GetRolePolicy",
      "iam:ListAttachedRolePolicies",
      "iam:ListInstanceProfilesForRole",
      "iam:ListOpenIDConnectProviders",
      "iam:ListRolePolicies",
      "route53:GetChange",
      "route53:GetHostedZone",
      "route53:ListHostedZones",
      "route53:ListHostedZonesByName",
      "route53:ListResourceRecordSets",
      "route53:ListTagsForResource",
      "s3:GetAccelerateConfiguration",
      "s3:GetBucket*",
      "s3:GetEncryptionConfiguration",
      "s3:GetLifecycleConfiguration",
      "s3:GetReplicationConfiguration",
      "s3:ListAllMyBuckets",
      "s3:ListBucket",
      "ssm:DescribeDocument",
      "ssm:DescribeDocumentPermission",
      "ssm:DescribeParameters",
      "ssm:GetDocument",
      "ssm:ListDocumentVersions",
      "ssm:ListTagsForResource",
      "sts:GetCallerIdentity",
    ]
    resources = ["*"]
  }

  statement {
    sid       = "ReadPublicAmiParameters"
    actions   = ["ssm:GetParameter", "ssm:GetParameters"]
    resources = ["arn:${local.partition}:ssm:${local.region}::parameter/aws/service/*"]
  }

  statement {
    sid     = "ReadProjectParameters"
    actions = ["ssm:GetParameter", "ssm:GetParameters"]
    resources = [
      var.parameter_root_arn_prefix,
      "${var.parameter_root_arn_prefix}/*",
    ]
  }
}

resource "aws_iam_role_policy" "terraform_plan" {
  name   = "${var.name_prefix}-github-terraform-plan"
  role   = aws_iam_role.terraform_plan.id
  policy = data.aws_iam_policy_document.terraform_plan.json
}

resource "aws_iam_role" "terraform_apply" {
  name                 = "${var.name_prefix}-github-terraform-apply"
  assume_role_policy   = data.aws_iam_policy_document.trust["terraform_apply"].json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "terraform_apply" {
  statement {
    sid       = "ReadStateBucket"
    actions   = ["s3:ListBucket", "s3:GetBucketLocation"]
    resources = [local.state_bucket_arn]
  }

  statement {
    sid       = "WriteState"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = [local.state_object_arn, local.state_lock_arn]
  }

  statement {
    sid = "ManageServiceResources"
    actions = [
      "acm:*",
      "cloudfront:*",
      "ec2:*",
      "rds:*",
      "route53:*",
      "sts:GetCallerIdentity",
    ]
    resources = ["*"]
  }

  statement {
    sid     = "ManageProjectBucketsAndRepositories"
    actions = ["s3:*", "ecr:*"]
    resources = [
      var.frontend_bucket_arn,
      "${var.frontend_bucket_arn}/*",
      var.ecr_repository_arn,
      var.ecr_cache_repository_arn,
    ]
  }

  statement {
    sid       = "DiscoverBucketsAndRepositories"
    actions   = ["s3:ListAllMyBuckets", "ecr:DescribeRepositories", "ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid     = "ManageProjectParametersAndDocuments"
    actions = ["ssm:*"]
    resources = [
      var.parameter_root_arn_prefix,
      "${var.parameter_root_arn_prefix}/*",
      "arn:${local.partition}:ssm:${local.region}:${local.account_id}:document/${var.name_prefix}-*",
    ]
  }

  statement {
    sid       = "DescribeParameters"
    actions   = ["ssm:DescribeParameters", "ssm:ListTagsForResource"]
    resources = ["*"]
  }

  statement {
    sid       = "ReadPublicAmiParameters"
    actions   = ["ssm:GetParameter", "ssm:GetParameters"]
    resources = ["arn:${local.partition}:ssm:${local.region}::parameter/aws/service/*"]
  }

  statement {
    sid = "ManageDatabaseMasterSecret"
    actions = [
      "secretsmanager:CreateSecret",
      "secretsmanager:DeleteSecret",
      "secretsmanager:DescribeSecret",
      "secretsmanager:RotateSecret",
      "secretsmanager:TagResource",
    ]
    resources = ["arn:${local.partition}:secretsmanager:${local.region}:${local.account_id}:secret:rds!db-*"]
  }

  statement {
    sid       = "DescribeDatabaseSecretKey"
    actions   = ["kms:DescribeKey"]
    resources = ["*"]
  }

  statement {
    sid       = "CreateDatabaseServiceLinkedRole"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["${local.iam_arn_prefix}:role/aws-service-role/rds.amazonaws.com/*"]

    condition {
      test     = "StringEquals"
      variable = "iam:AWSServiceName"
      values   = ["rds.amazonaws.com"]
    }
  }

  statement {
    sid     = "ManageProjectIdentities"
    actions = ["iam:*"]
    resources = [
      "${local.iam_arn_prefix}:role/${var.name_prefix}-*",
      "${local.iam_arn_prefix}:policy/${var.name_prefix}-*",
      "${local.iam_arn_prefix}:instance-profile/${var.name_prefix}-*",
    ]
  }

  statement {
    sid = "ReadSharedIdentities"
    actions = [
      "iam:GetOpenIDConnectProvider",
      "iam:ListOpenIDConnectProviders",
      "iam:GetPolicy",
      "iam:GetPolicyVersion",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "terraform_apply" {
  name   = "${var.name_prefix}-github-terraform-apply"
  role   = aws_iam_role.terraform_apply.id
  policy = data.aws_iam_policy_document.terraform_apply.json
}

resource "aws_iam_role" "migrate" {
  name                 = "${var.name_prefix}-github-migrate"
  assume_role_policy   = data.aws_iam_policy_document.trust["migrate"].json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "migrate" {
  statement {
    sid     = "ForwardPortThroughBackendInstance"
    actions = ["ssm:StartSession"]
    resources = [
      var.instance_arn,
      "arn:${local.partition}:ssm:${local.region}::document/AWS-StartPortForwardingSessionToRemoteHost",
    ]

    condition {
      test     = "BoolIfExists"
      variable = "ssm:SessionDocumentAccessCheck"
      values   = ["true"]
    }
  }

  statement {
    sid = "ManageOwnSessions"
    actions = [
      "ssm:ResumeSession",
      "ssm:TerminateSession",
      "ssmmessages:OpenDataChannel",
    ]
    resources = ["arn:${local.partition}:ssm:${local.region}:${local.account_id}:session/*"]

    condition {
      test     = "StringEquals"
      variable = "ssm:resourceTag/aws:ssmmessages:session-id"
      values   = ["&{aws:userid}"]
    }
  }

  statement {
    sid = "ReadDatabaseConnectionParameters"
    actions = [
      "ssm:GetParameter",
      "ssm:GetParameters",
      "ssm:GetParametersByPath",
    ]
    resources = [
      var.database_parameter_arn_prefix,
      "${var.database_parameter_arn_prefix}/*",
      "${var.deploy_parameter_arn_prefix}/INSTANCE_ID",
    ]
  }

  dynamic "statement" {
    for_each = var.allow_ci_master_secret_read ? [var.master_user_secret_arn] : []

    content {
      sid       = "ReadDatabaseMasterSecret"
      actions   = ["secretsmanager:DescribeSecret", "secretsmanager:GetSecretValue"]
      resources = [statement.value]
    }
  }
}

resource "aws_iam_role_policy" "migrate" {
  name   = "${var.name_prefix}-github-migrate"
  role   = aws_iam_role.migrate.id
  policy = data.aws_iam_policy_document.migrate.json
}
