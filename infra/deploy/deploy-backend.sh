#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  cat >&2 <<'TEXT'
usage: deploy-backend.sh [--tag <git sha>] [--roll-only] [--registry-cache] [--timeout <seconds>]

Builds apps/backend (target api, linux/amd64), pushes it to ECR tagged with the
git SHA and rolls the instance to that tag through the deploy SSM document.

  --tag <git sha>     40-character commit to deploy (default: HEAD)
  --roll-only         skip the build; the tag must already exist in ECR (rollback)
  --registry-cache    reuse and update the layer cache kept in the build cache
                      repository (needs a docker-container buildx builder)
  --timeout <seconds> how long to wait for the instance (default: 1500)

FACEMATCH_SOURCE_ROOT builds another checkout of this repository (a rollback to
an older commit) while the deploy document is still compared with the files next
to this script.
TEXT
  exit 64
}

tag=""
roll_only=0
registry_cache=0
timeout_seconds=1500
while [[ $# -gt 0 ]]; do
  case "$1" in
    --tag)
      [[ $# -ge 2 ]] || usage
      tag="$2"
      shift 2
      ;;
    --roll-only)
      roll_only=1
      shift
      ;;
    --registry-cache)
      registry_cache=1
      shift
      ;;
    --timeout)
      [[ $# -ge 2 ]] || usage
      timeout_seconds="$2"
      shift 2
      ;;
    *)
      usage
      ;;
  esac
done
[[ "$timeout_seconds" =~ ^[0-9]+$ ]] || usage

require_commands aws git python3
require_region
root="$(source_root)"
instance_files="$(repository_root)/infra/terraform/modules/backend/instance"

head_sha="$(git -C "$root" rev-parse HEAD)"
tag="${tag:-$head_sha}"
[[ "$tag" =~ ^[0-9a-f]{40}$ ]] || fail "the tag must be a full 40-character lowercase git SHA"

repository_url="$(read_parameter deploy/ECR_REPOSITORY_URL "apply the Terraform environment first")"
instance_id="$(read_parameter deploy/INSTANCE_ID "apply the Terraform environment first")"
document_name="$(read_parameter deploy/DOCUMENT_NAME "apply the Terraform environment first")"
registry="${repository_url%%/*}"
repository_name="${repository_url#*/}"
image="$repository_url:$tag"

image_exists() {
  aws ecr describe-images --repository-name "$repository_name" --image-ids "imageTag=$tag" \
    --query 'imageDetails[0].imageDigest' --output text > /dev/null 2>&1
}

document_content="$(aws ssm get-document --name "$document_name" --query Content --output text)" ||
  fail "could not read the deploy document $document_name; apply the Terraform environment first"
document_check='
import base64
import json
import sys

commands = "\n".join(json.loads(sys.stdin.read())["mainSteps"][0]["inputs"]["runCommand"])
quote = chr(39)
stale = []
for path in sys.argv[1:]:
    with open(path, "rb") as handle:
        encoded = base64.b64encode(handle.read()).decode()
    if f"echo {quote}{encoded}{quote} " not in commands:
        stale.append(path.rsplit("/", 1)[-1])
if stale:
    sys.exit("stale in the document: " + ", ".join(stale))
'
python3 -c "$document_check" "$instance_files/compose.yaml" "$instance_files/remote-deploy.sh" <<< "$document_content" ||
  fail "the deploy document $document_name does not carry the instance files of this checkout; apply the Terraform environment before deploying"
echo "==> $document_name carries the instance files of this checkout"


if image_exists; then
  echo "==> $image already exists in ECR, skipping the build"
elif [[ "$roll_only" == 1 ]]; then
  fail "$image does not exist in ECR; --roll-only needs a tag that was already pushed"
else
  [[ "$tag" == "$head_sha" ]] || fail "only HEAD ($head_sha) can be built; check out $tag or use --roll-only"
  if [[ -n "$(git -C "$root" status --porcelain -- apps/backend)" ]]; then
    fail "apps/backend has uncommitted changes; the image tag must match the commit"
  fi
  require_commands docker
  extra_build_args=()
  if [[ -n "${FACEMATCH_BUILDX_ARGS:-}" ]]; then
    read -r -a extra_build_args <<< "$FACEMATCH_BUILDX_ARGS"
  fi
  if [[ "$registry_cache" == 1 ]]; then
    cache_ref="$(read_parameter deploy/ECR_CACHE_REPOSITORY_URL "apply the Terraform environment first"):api"
    extra_build_args+=(
      --cache-from "type=registry,ref=$cache_ref"
      --cache-to "type=registry,ref=$cache_ref,mode=max,image-manifest=true,oci-mediatypes=true"
    )
  fi
  echo "==> logging in to $registry"
  aws ecr get-login-password | docker login --username AWS --password-stdin "$registry" > /dev/null
  echo "==> building and pushing $image"
  docker buildx build --platform linux/amd64 --target api --provenance=false \
    --tag "$image" --push ${extra_build_args[@]+"${extra_build_args[@]}"} "$root/apps/backend"
fi

echo "==> rolling $instance_id to $tag with $document_name"
command_id="$(aws ssm send-command --document-name "$document_name" --instance-ids "$instance_id" \
  --parameters "ImageTag=$tag" --comment "deploy backend $tag" \
  --query Command.CommandId --output text)"
echo "==> command $command_id"

deadline=$((SECONDS + timeout_seconds))
status="Pending"
while true; do
  status="$(aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance_id" \
    --query Status --output text 2> /dev/null || echo Pending)"
  case "$status" in
    Pending | InProgress | Delayed) ;;
    *) break ;;
  esac
  if ((SECONDS >= deadline)); then
    fail "timed out after ${timeout_seconds}s waiting for command $command_id (last status: $status)"
  fi
  sleep 5
done

aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance_id" \
  --query StandardOutputContent --output text || true
aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance_id" \
  --query StandardErrorContent --output text >&2 || true

[[ "$status" == "Success" ]] || fail "deploy of $tag finished with status $status"
echo "==> backend is running $tag"
