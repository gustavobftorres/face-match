#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

local_port="${FACEMATCH_DB_LOCAL_PORT:-15432}"
[[ "$local_port" =~ ^[0-9]+$ ]] || fail "FACEMATCH_DB_LOCAL_PORT must be a port number"

require_commands aws session-manager-plugin
require_region

instance_id="$(read_parameter deploy/INSTANCE_ID "apply the Terraform environment first")"
database_host="$(read_parameter database/HOST)"
database_port="$(read_parameter database/PORT)"

echo "==> forwarding 127.0.0.1:$local_port to $database_host:$database_port through $instance_id" >&2
echo "==> keep this terminal open; close it with Ctrl-C when the work is done" >&2
exec aws ssm start-session --target "$instance_id" \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters "{\"host\":[\"$database_host\"],\"portNumber\":[\"$database_port\"],\"localPortNumber\":[\"$local_port\"]}"
