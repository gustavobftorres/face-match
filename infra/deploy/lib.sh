#!/usr/bin/env bash

fail() {
  echo "error: $*" >&2
  exit 1
}

require_commands() {
  local name
  for name in "$@"; do
    command -v "$name" > /dev/null 2>&1 || fail "$name is required but was not found in PATH"
  done
}

repository_root() {
  cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd
}

source_root() {
  local root="${FACEMATCH_SOURCE_ROOT:-}"
  if [[ -z "$root" ]]; then
    repository_root
    return 0
  fi
  [[ -d "$root/apps/backend" && -d "$root/apps/frontend" ]] || fail "FACEMATCH_SOURCE_ROOT must be a checkout of this repository"
  (cd "$root" && pwd)
}

parameter_root() {
  local root="${FACEMATCH_PARAMETER_ROOT:-/facematch/production}"
  [[ "$root" =~ ^/[A-Za-z0-9_./-]+[^/]$ ]] || fail "FACEMATCH_PARAMETER_ROOT must look like /project/environment"
  printf '%s' "$root"
}

require_region() {
  local region="${AWS_REGION:-${AWS_DEFAULT_REGION:-}}"
  if [[ -z "$region" ]]; then
    region="$(aws configure get region 2> /dev/null || true)"
  fi
  [[ -n "$region" ]] || fail "set AWS_REGION to the region of the Terraform environment"
  export AWS_REGION="$region"
  export AWS_DEFAULT_REGION="$region"
}

read_parameter() {
  local name hint output errors error_file
  name="$(parameter_root)/$1"
  hint="${2:-}"
  error_file="$(mktemp)"
  if output="$(aws ssm get-parameter --name "$name" --query Parameter.Value --output text 2> "$error_file")"; then
    rm -f "$error_file"
    printf '%s' "$output"
    return 0
  fi
  errors="$(< "$error_file")"
  rm -f "$error_file"
  if [[ "$errors" == *ParameterNotFound* ]]; then
    fail "SSM parameter $name does not exist${hint:+ ($hint)}"
  fi
  fail "could not read SSM parameter $name: $errors"
}
