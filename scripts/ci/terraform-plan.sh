#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'TEXT'
usage: terraform-plan.sh [--apply]

Run from a Terraform environment directory with AWS credentials. Plans against
the real state and prints the plan; with --apply it applies that plan only when
it is identical to the one already reviewed.

  STATE_BUCKET     state bucket of the S3 backend
  STATE_REGION     region of the state bucket
  TFVARS           content of the environment's terraform.tfvars (no secrets)
  REVIEWED_DIGEST  with --apply: digest printed by the reviewed plan
TEXT
  exit 64
}

apply=0
case "${1:-}" in
  "") ;;
  --apply) apply=1 ;;
  *) usage ;;
esac
[[ $# -le 1 ]] || usage

: "${STATE_BUCKET:?STATE_BUCKET is required}"
: "${STATE_REGION:?STATE_REGION is required}"
[[ -n "${TFVARS:-}" ]] || {
  echo "error: TFVARS is empty; store the environment's terraform.tfvars in the TERRAFORM_TFVARS repository variable" >&2
  exit 1
}

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir" ci.auto.tfvars' EXIT
plan_file="$work_dir/tfplan"
plan_text="$work_dir/plan.txt"

printf '%s\n' "$TFVARS" > ci.auto.tfvars
terraform init -input=false -backend-config="bucket=$STATE_BUCKET" -backend-config="region=$STATE_REGION"

status=0
terraform plan -input=false -lock-timeout=5m -detailed-exitcode -out="$plan_file" > "$work_dir/plan.log" 2>&1 || status=$?
case "$status" in
  0) changes=false ;;
  2) changes=true ;;
  *)
    cat "$work_dir/plan.log" >&2
    exit "$status"
    ;;
esac

terraform show -no-color "$plan_file" > "$plan_text"
digest="$(shasum -a 256 "$plan_text" | cut -d' ' -f1)"
cat "$plan_text"
echo "==> plan digest $digest (changes: $changes)"

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  printf 'changes=%s\ndigest=%s\n' "$changes" "$digest" >> "$GITHUB_OUTPUT"
fi
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    if [[ "$apply" == 1 ]]; then
      echo "### Terraform apply"
    else
      echo "### Terraform plan"
    fi
    echo
    echo "Digest \`$digest\`, changes: $changes"
    echo
    echo '```'
    tail -c 60000 "$plan_text"
    echo '```'
  } >> "$GITHUB_STEP_SUMMARY"
fi

[[ "$apply" == 1 ]] || exit 0

: "${REVIEWED_DIGEST:?REVIEWED_DIGEST is required with --apply}"
if [[ "$digest" != "$REVIEWED_DIGEST" ]]; then
  echo "error: the plan changed since it was reviewed ($REVIEWED_DIGEST); run the workflow again and review the new plan" >&2
  exit 1
fi
if [[ "$changes" == false ]]; then
  echo "==> nothing to apply"
  exit 0
fi
terraform apply -input=false -lock-timeout=5m "$plan_file"
