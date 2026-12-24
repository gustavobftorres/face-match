#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  cat >&2 <<'TEXT'
usage: plan-release.sh --target <git sha> [--mode auto|both|backend|frontend]
                       [--backend-base <git sha>] [--frontend-base <git sha>]
                       [--main <ref>] [--tooling <git sha>]

Decides which components a release of <target> must deploy and prints
backend=<true|false>, frontend=<true|false> and one reason for each.

  --mode           auto compares each component with its last deployed commit;
                   the other modes force the named components (default: auto)
  --backend-base   commit the backend last deployed from (empty: never deployed)
  --frontend-base  commit the frontend last deployed from (empty: never deployed)
  --main           ref the target must belong to (default: origin/main)
  --tooling        commit whose instance files the deploy document was built
                   from; fails when the target carries different instance files
TEXT
  exit 64
}

target=""
mode="auto"
backend_base=""
frontend_base=""
main_ref="origin/main"
tooling=""
while [[ $# -gt 0 ]]; do
  [[ $# -ge 2 ]] || usage
  case "$1" in
    --target) target="$2" ;;
    --mode) mode="$2" ;;
    --backend-base) backend_base="$2" ;;
    --frontend-base) frontend_base="$2" ;;
    --main) main_ref="$2" ;;
    --tooling) tooling="$2" ;;
    *) usage ;;
  esac
  shift 2
done

sha_pattern='^[0-9a-f]{40}$'
[[ "$target" =~ $sha_pattern ]] || fail "--target must be a full 40-character lowercase git SHA"
[[ -z "$backend_base" || "$backend_base" =~ $sha_pattern ]] || fail "--backend-base must be a full git SHA"
[[ -z "$frontend_base" || "$frontend_base" =~ $sha_pattern ]] || fail "--frontend-base must be a full git SHA"
[[ -z "$tooling" || "$tooling" =~ $sha_pattern ]] || fail "--tooling must be a full git SHA"
case "$mode" in
  auto | both | backend | frontend) ;;
  *) usage ;;
esac

require_commands git
root="$(repository_root)"

backend_paths=(
  apps/backend/.dockerignore
  apps/backend/Dockerfile
  apps/backend/app
  apps/backend/requirements*.txt
  apps/backend/scripts
  apps/backend/start.sh
  apps/backend/start_worker.sh
  infra/terraform/modules/backend/deploy.tf
  infra/terraform/modules/backend/instance
)
frontend_paths=(
  apps/frontend
)
instance_paths=(
  infra/terraform/modules/backend/deploy.tf
  infra/terraform/modules/backend/instance
)

git -C "$root" cat-file -e "$target^{commit}" 2> /dev/null || fail "commit $target is not in this checkout"
git -C "$root" rev-parse --verify --quiet "$main_ref^{commit}" > /dev/null || fail "ref $main_ref is not in this checkout"
git -C "$root" merge-base --is-ancestor "$target" "$main_ref" ||
  fail "commit $target is not part of $main_ref; only reviewed commits of the main branch are deployed"

if [[ -n "$tooling" && "$tooling" != "$target" ]]; then
  git -C "$root" cat-file -e "$tooling^{commit}" 2> /dev/null || fail "commit $tooling is not in this checkout"
  git -C "$root" diff --quiet "$tooling" "$target" -- "${instance_paths[@]}" ||
    fail "the instance files of $target differ from those of $tooling, the commit this workflow runs from; run the Deploy workflow from the current main so the image is not paired with older instance files"
fi

decision=""
reason=""
decide() {
  local component="$1" base="$2"
  shift 2
  if [[ "$mode" != "auto" ]]; then
    if [[ "$mode" == "both" || "$mode" == "$component" ]]; then
      decision=true
      reason="requested"
    else
      decision=false
      reason="not requested"
    fi
    return 0
  fi
  if [[ -z "$base" ]]; then
    decision=true
    reason="never deployed by the pipeline"
  elif [[ "$base" == "$target" ]]; then
    decision=false
    reason="this commit is already deployed"
  elif ! git -C "$root" cat-file -e "$base^{commit}" 2> /dev/null; then
    decision=true
    reason="the last deployed commit $base is unknown to this checkout"
  elif git -C "$root" merge-base --is-ancestor "$target" "$base"; then
    decision=false
    reason="superseded by the newer deployed commit $base"
  elif git -C "$root" diff --quiet "$base" "$target" -- "$@"; then
    decision=false
    reason="unchanged since $base"
  else
    decision=true
    reason="changed since $base"
  fi
}

decide backend "$backend_base" "${backend_paths[@]}"
printf 'backend=%s\nbackend_reason=%s\n' "$decision" "$reason"
decide frontend "$frontend_base" "${frontend_paths[@]}"
printf 'frontend=%s\nfrontend_reason=%s\n' "$decision" "$reason"
