#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  cat >&2 <<'TEXT'
usage: db-owner-run.sh -- <command> [arguments...]

Runs one command with the migration owner credentials of the RDS database in its
environment (DATABASE_URL, OWNER_URL and PGPASSWORD), through the tunnel opened
by db-tunnel.sh. The credentials exist only in that command's process.

example (from apps/backend):
  ../../infra/deploy/db-owner-run.sh -- venv/bin/python -m app.db.migrate
TEXT
  exit 64
}

[[ $# -ge 2 && "$1" == "--" ]] || usage
shift

if [[ -n "${CI:-}" || -n "${GITHUB_ACTIONS:-}" ]]; then
  fail "the migration owner is used only from the operator machine, never from a pipeline"
fi

local_port="${FACEMATCH_DB_LOCAL_PORT:-15432}"
[[ "$local_port" =~ ^[0-9]+$ ]] || fail "FACEMATCH_DB_LOCAL_PORT must be a port number"

require_commands aws python3
require_region

if ! (exec 3<> "/dev/tcp/127.0.0.1/$local_port") 2> /dev/null; then
  fail "nothing is listening on 127.0.0.1:$local_port; start infra/deploy/db-tunnel.sh in another terminal"
fi

identifier="$(read_parameter database/IDENTIFIER "apply the Terraform environment first")"
database_name="$(read_parameter database/NAME)"
description="$(aws rds describe-db-instances --db-instance-identifier "$identifier" \
  --query 'DBInstances[0].[MasterUsername,MasterUserSecret.SecretArn]' --output text)"
read -r master_username secret_arn <<< "$description"
[[ -n "$master_username" && "$secret_arn" == arn:* ]] || fail "could not resolve the master user secret of $identifier"

password="$(aws secretsmanager get-secret-value --secret-id "$secret_arn" --query SecretString --output text |
  python3 -c 'import json, sys; print(json.load(sys.stdin)["password"], end="")')"
[[ -n "$password" ]] || fail "the master user secret has no password"

owner_url="postgresql://$master_username@127.0.0.1:$local_port/$database_name?sslmode=require"
PGPASSWORD="$password" DATABASE_URL="$owner_url" OWNER_URL="$owner_url" exec "$@"
