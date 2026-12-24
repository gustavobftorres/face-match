#!/bin/bash
set -euo pipefail

fail() {
  echo "deploy: $*" >&2
  exit 1
}

tag="${1:-}"
[[ "$tag" =~ ^[0-9a-f]{40}$ ]] || fail "image tag must be a 40-character lowercase git SHA"

stack_env="${FACEMATCH_STACK_ENV:?FACEMATCH_STACK_ENV is required}"
[[ -r "$stack_env" ]] || fail "stack configuration $stack_env is missing"
while IFS='=' read -r key value; do
  [[ "$key" =~ ^FACEMATCH_[A-Z0-9_]+$ ]] || fail "unexpected entry in $stack_env"
  export "$key=$value"
done < "$stack_env"

export HOME=/root
export DOCKER_CONFIG=/root/.docker
export AWS_DEFAULT_REGION="$FACEMATCH_AWS_REGION"
umask 077

app_dir="$FACEMATCH_APP_DIR"
compose_file="$app_dir/compose.yaml"
runtime_env="$app_dir/runtime.env"
release_env="$app_dir/release.env"
previous_runtime_env="$app_dir/runtime.env.previous"
placeholder="CHANGE_ME"

exec 9>"$app_dir/deploy.lock"
flock -n 9 || fail "another deploy is running"

work_dir="$(mktemp -d "$app_dir/.deploy.XXXXXX")"
trap 'rm -rf "$work_dir"' EXIT

compose() {
  local release_file="$1"
  shift
  docker compose --project-name facematch --file "$compose_file" \
    --env-file "$stack_env" --env-file "$release_file" "$@"
}

write_release() {
  printf 'FACEMATCH_IMAGE_TAG=%s\n' "$2" > "$1"
}

current_tag() {
  if [[ -f "$release_env" ]]; then
    sed -n 's/^FACEMATCH_IMAGE_TAG=//p' "$release_env"
  fi
}

render_runtime_env() {
  aws ssm get-parameters-by-path --path "$FACEMATCH_PARAMETER_PATH" --recursive --with-decryption \
    --output json > "$work_dir/parameters.json"
  python3 - "$work_dir/parameters.json" "$1" "$placeholder" <<'PY'
import json
import re
import sys

source, target, placeholder = sys.argv[1:4]
required = [
    "DATABASE_URL",
    "ORIGIN_VERIFY_SECRETS",
    "HUB_HOSTS",
    "APP_BASE_DOMAIN",
    "SESSION_COOKIE_SECURE",
    "THUMBNAIL_CACHE_DIR",
    "LOCAL_STORAGE_DIR",
]
forbidden = {"DATABASE_ADMIN_URL"}
owned_by_compose = {"REDIS_URL", "PORT", "UVICORN_TIMEOUT_KEEP_ALIVE"}
values = {}
problems = []
with open(source) as handle:
    parameters = json.load(handle)["Parameters"]
for parameter in parameters:
    name = parameter["Name"].rsplit("/", 1)[-1]
    value = parameter["Value"]
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", name):
        problems.append(f"{name}: not a valid environment variable name")
    elif name in forbidden:
        problems.append(f"{name}: the migration owner URL must never reach the instance")
    elif name in owned_by_compose:
        problems.append(f"{name}: set by the Compose file, remove the parameter")
    elif value == placeholder:
        problems.append(f"{name}: still holds the placeholder, set it with aws ssm put-parameter --overwrite")
    elif "\n" in value or "\r" in value or "'" in value:
        problems.append(f"{name}: contains a line break or a single quote")
    elif value.endswith("\\"):
        problems.append(f"{name}: ends with a backslash")
    else:
        values[name] = value
for name in required:
    if name not in values and not any(problem.startswith(f"{name}:") for problem in problems):
        problems.append(f"{name}: parameter is missing (several are created together with the CloudFront distribution)")
if problems:
    print("deploy: refusing to start with this configuration:", file=sys.stderr)
    for problem in sorted(problems):
        print(f"  - {problem}", file=sys.stderr)
    sys.exit(1)
with open(target, "w") as handle:
    for name in sorted(values):
        handle.write(f"{name}='{values[name]}'\n")
PY
  rm -f "$work_dir/parameters.json"
}

report_failure() {
  compose "$release_env" ps --all || true
  compose "$release_env" logs --no-color --tail 60 api worker || true
}

previous_tag="$(current_tag)"
candidate_release="$work_dir/release.env"
candidate_runtime="$work_dir/runtime.env"

echo "deploy: rendering configuration from $FACEMATCH_PARAMETER_PATH"
render_runtime_env "$candidate_runtime"

echo "deploy: pulling $FACEMATCH_IMAGE_REPOSITORY:$tag"
write_release "$candidate_release" "$tag"
if [[ ! -f "$runtime_env" ]]; then
  install -m 0600 "$candidate_runtime" "$runtime_env"
  created_runtime_for_pull=1
fi
if ! compose "$candidate_release" pull --quiet; then
  if [[ "${created_runtime_for_pull:-0}" == 1 ]]; then
    rm -f "$runtime_env"
  fi
  fail "could not pull the image; the running stack was not touched"
fi

install -d -m 0750 -o 1000 -g 1000 "$FACEMATCH_DATA_DIR" "$FACEMATCH_DATA_DIR/thumbnails" \
  "$FACEMATCH_DATA_DIR/media" "$FACEMATCH_DATA_DIR/celery"

saved_previous_runtime=0
if [[ -f "$runtime_env" && "${created_runtime_for_pull:-0}" != 1 ]]; then
  cp -p "$runtime_env" "$previous_runtime_env"
  saved_previous_runtime=1
fi
install -m 0600 "$candidate_runtime" "$runtime_env"
write_release "$release_env" "$tag"

echo "deploy: starting ${tag} (previous: ${previous_tag:-none})"
if compose "$release_env" up --detach --remove-orphans --wait --wait-timeout "$FACEMATCH_HEALTH_TIMEOUT"; then
  compose "$release_env" ps
  docker image prune --all --force --filter "until=72h" > /dev/null || true
  echo "deploy: $tag is healthy"
  exit 0
fi

echo "deploy: $tag did not become healthy" >&2
report_failure

if [[ -z "$previous_tag" ]]; then
  fail "no previous release to roll back to; the stack is left as it is for inspection"
fi
if [[ "$previous_tag" == "$tag" && "$saved_previous_runtime" != 1 ]]; then
  fail "no previous release or configuration to roll back to; the stack is left as it is for inspection"
fi

if [[ "$previous_tag" == "$tag" ]]; then
  restored="$tag with the previous configuration"
else
  restored="$previous_tag"
fi
echo "deploy: rolling back to $restored" >&2
if [[ "$saved_previous_runtime" == 1 ]]; then
  install -m 0600 "$previous_runtime_env" "$runtime_env"
fi
write_release "$release_env" "$previous_tag"
if compose "$release_env" up --detach --remove-orphans --wait --wait-timeout "$FACEMATCH_HEALTH_TIMEOUT"; then
  fail "rolled back to $restored after $tag failed"
fi
report_failure
fail "rollback to $restored also failed"
