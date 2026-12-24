#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  cat >&2 <<'TEXT'
usage: deploy-frontend.sh [--skip-install] [--wait]

Builds apps/frontend with the VITE_* parameters stored in SSM, uploads it to the
frontend bucket and invalidates the CloudFront distribution.

  --skip-install  reuse the existing node_modules instead of running npm ci
  --wait          wait until the invalidation completes

FACEMATCH_ASSET_RETENTION_DAYS (default 30) is how long hashed files of earlier
builds stay in the bucket.
TEXT
  exit 64
}

skip_install=0
wait_for_invalidation=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-install) skip_install=1 ;;
    --wait) wait_for_invalidation=1 ;;
    *) usage ;;
  esac
  shift
done

retention_days="${FACEMATCH_ASSET_RETENTION_DAYS:-30}"
[[ "$retention_days" =~ ^[0-9]+$ ]] || fail "FACEMATCH_ASSET_RETENTION_DAYS must be a whole number of days"

require_commands aws npm python3
require_region
root="$(repository_root)"
frontend="$root/apps/frontend"
dist="$frontend/dist"
not_ready="created together with the CloudFront distribution, which does not exist yet"

bucket="$(read_parameter deploy/FRONTEND_BUCKET "$not_ready")"
distribution_id="$(read_parameter deploy/DISTRIBUTION_ID "$not_ready")"
site_url="$(read_parameter deploy/SITE_URL "$not_ready")"

build_environment="$(aws ssm get-parameters-by-path --path "$(parameter_root)/frontend" --recursive --output json |
  python3 -c '
import json
import re
import sys

values = {}
for parameter in json.load(sys.stdin)["Parameters"]:
    name = parameter["Name"].rsplit("/", 1)[-1]
    value = parameter["Value"]
    if name in ("VITE_STANDALONE_CLIENT", "VITE_API_URL"):
        sys.exit(f"{name} must not be a frontend parameter in this deployment")
    if re.fullmatch(r"VITE_[A-Z0-9_]+", name) and "\n" not in value:
        values[name] = value
for required in ("VITE_HUB_HOSTS", "VITE_APP_BASE_DOMAIN"):
    if required not in values:
        sys.exit(f"missing {required}")
for name in sorted(values):
    print(f"{name}={values[name]}")
')" || fail "frontend build parameters are incomplete or invalid under $(parameter_root)/frontend ($not_ready)"

build_variables=()
while IFS= read -r line; do
  [[ -n "$line" ]] && build_variables+=("$line")
done <<< "$build_environment"

echo "==> building the frontend for $site_url"
(
  cd "$frontend"
  if [[ "$skip_install" == 0 ]]; then
    npm ci
  fi
  rm -rf dist
  env VITE_STANDALONE_CLIENT= VITE_API_URL= "${build_variables[@]}" npm run build
)
[[ -f "$dist/index.html" && -d "$dist/assets" ]] || fail "the build did not produce dist/index.html and dist/assets"

echo "==> uploading hashed assets to s3://$bucket/assets"
aws s3 sync "$dist/assets" "s3://$bucket/assets" --only-show-errors \
  --cache-control "public,max-age=31536000,immutable"

echo "==> uploading the remaining static files"
aws s3 sync "$dist" "s3://$bucket" --only-show-errors --delete \
  --exclude "assets/*" --exclude "index.html" --exclude "*.md" \
  --cache-control "public,max-age=3600"

echo "==> publishing index.html"
aws s3 cp "$dist/index.html" "s3://$bucket/index.html" --only-show-errors \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8"

echo "==> removing hashed assets unused for more than $retention_days days"
stale_keys="$(aws s3api list-objects-v2 --bucket "$bucket" --prefix assets/ --output json |
  python3 -c '
import datetime
import json
import os
import sys

dist_assets, retention_days = sys.argv[1], int(sys.argv[2])
current = set()
for directory, _, files in os.walk(dist_assets):
    for name in files:
        relative = os.path.relpath(os.path.join(directory, name), dist_assets)
        current.add("assets/" + relative.replace(os.sep, "/"))
cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=retention_days)
listing = sys.stdin.read().strip()
contents = (json.loads(listing).get("Contents") or []) if listing else []
for item in contents:
    modified = datetime.datetime.fromisoformat(item["LastModified"].replace("Z", "+00:00"))
    if item["Key"] not in current and modified < cutoff and "\n" not in item["Key"]:
        print(item["Key"])
' "$dist/assets" "$retention_days")"
removed=0
while IFS= read -r key; do
  [[ -n "$key" ]] || continue
  aws s3 rm "s3://$bucket/$key" --only-show-errors
  removed=$((removed + 1))
done <<< "$stale_keys"
echo "==> removed $removed stale asset(s)"

echo "==> invalidating distribution $distribution_id"
invalidation_id="$(aws cloudfront create-invalidation --distribution-id "$distribution_id" --paths "/*" \
  --query Invalidation.Id --output text)"
if [[ "$wait_for_invalidation" == 1 ]]; then
  aws cloudfront wait invalidation-completed --distribution-id "$distribution_id" --id "$invalidation_id"
fi
echo "==> frontend published at $site_url (invalidation $invalidation_id)"
