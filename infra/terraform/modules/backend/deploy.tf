locals {
  stack_env_path = "${var.app_directory}/stack.env"

  stack_env = join("\n", [
    "FACEMATCH_APP_DIR=${var.app_directory}",
    "FACEMATCH_DATA_DIR=${local.host_data_directory}",
    "FACEMATCH_CONTAINER_DATA_DIR=${var.container_data_directory}",
    "FACEMATCH_PARAMETER_PATH=${var.parameter_path}",
    "FACEMATCH_IMAGE_REPOSITORY=${local.ecr_repository_url}",
    "FACEMATCH_API_PORT=${var.api_origin_port}",
    "FACEMATCH_AWS_REGION=${data.aws_region.current.region}",
    "FACEMATCH_HEALTH_TIMEOUT=${var.health_timeout_seconds}",
    "FACEMATCH_API_MEMORY=${var.api_memory_limit}",
    "FACEMATCH_API_MEMORY_SWAP=${var.api_memory_swap_limit}",
    "FACEMATCH_WORKER_MEMORY=${var.worker_memory_limit}",
    "FACEMATCH_WORKER_MEMORY_SWAP=${var.worker_memory_swap_limit}",
    "",
  ])

  instance_files = {
    "${var.app_directory}/compose.yaml"     = { mode = "0640", content = file("${path.module}/instance/compose.yaml") }
    "${var.app_directory}/remote-deploy.sh" = { mode = "0700", content = file("${path.module}/instance/remote-deploy.sh") }
    (local.stack_env_path)                  = { mode = "0640", content = local.stack_env }
  }

  deploy_commands = concat(
    [
      "#!/bin/bash",
      "set -euo pipefail",
      "umask 077",
      "install -d -m 0750 '${var.app_directory}'",
    ],
    flatten([
      for path in sort(keys(local.instance_files)) : [
        "echo '${base64encode(local.instance_files[path].content)}' | base64 -d > '${path}.new'",
        "chmod ${local.instance_files[path].mode} '${path}.new'",
        "mv -f '${path}.new' '${path}'",
      ]
    ]),
    [
      "exec env FACEMATCH_STACK_ENV='${local.stack_env_path}' '${var.app_directory}/remote-deploy.sh' '{{ ImageTag }}'",
    ],
  )
}

resource "aws_ssm_document" "deploy" {
  name            = "${var.name_prefix}-deploy-backend"
  document_type   = "Command"
  document_format = "JSON"
  target_type     = "/AWS::EC2::Instance"

  content = jsonencode({
    schemaVersion = "2.2"
    description   = "Rolls the Face Match backend stack to one immutable image tag"
    parameters = {
      ImageTag = {
        type           = "String"
        description    = "Git commit SHA used as the immutable ECR image tag"
        allowedPattern = "^[0-9a-f]{40}$"
      }
    }
    mainSteps = [
      {
        action = "aws:runShellScript"
        name   = "deployBackend"
        inputs = {
          timeoutSeconds = tostring(var.health_timeout_seconds * 2 + 600)
          runCommand     = local.deploy_commands
        }
      }
    ]
  })
}
