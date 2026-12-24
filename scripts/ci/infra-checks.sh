#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

for tool in shellcheck terraform; do
  command -v "$tool" > /dev/null 2>&1 || {
    echo "error: $tool is required for the infra checks" >&2
    exit 1
  }
done

step() {
  printf '\n==> %s\n' "$1"
}

scripts=(infra/deploy/*.sh infra/terraform/modules/backend/instance/*.sh scripts/ci/*.sh)

step "Shell syntax and shellcheck"
for script in "${scripts[@]}"; do
  bash -n "$script"
done
shellcheck -x -P SCRIPTDIR "${scripts[@]}"

step "actionlint"
if command -v actionlint > /dev/null 2>&1; then
  actionlint
elif [[ -n "${CI:-}" ]]; then
  echo "error: actionlint is required in CI" >&2
  exit 1
else
  echo "actionlint is not installed, skipping the workflow lint"
fi

export TF_IN_AUTOMATION=1
export TF_PLUGIN_CACHE_DIR="${TF_PLUGIN_CACHE_DIR:-$HOME/.terraform.d/plugin-cache}"
mkdir -p "$TF_PLUGIN_CACHE_DIR"
data_root="$(mktemp -d)"
trap 'rm -rf "$data_root"' EXIT

isolate() {
  export TF_DATA_DIR="$data_root/${1//\//_}"
}

step "terraform fmt"
terraform fmt -check -recursive infra/terraform

for directory in infra/terraform/bootstrap infra/terraform/envs/production; do
  step "terraform validate in $directory"
  isolate "$directory"
  terraform -chdir="$directory" init -backend=false -input=false > /dev/null
  terraform -chdir="$directory" validate
done

for directory in infra/terraform/envs/production infra/terraform/modules/*/; do
  directory="${directory%/}"
  [[ -d "$directory/tests" ]] || continue
  step "terraform test in $directory"
  isolate "$directory"
  terraform -chdir="$directory" init -backend=false -input=false > /dev/null
  terraform -chdir="$directory" test
done
