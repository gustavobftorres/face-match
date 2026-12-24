#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  cat >&2 <<'TEXT'
usage: github-deployment.sh last <environment>
       github-deployment.sh record <environment> <git sha> [url]

Keeps the last deployed commit of one component as a GitHub deployment of this
repository. "last" prints the commit of the newest successful deployment (empty
when there is none) and "record" stores a successful one.

Needs GITHUB_REPOSITORY and a token in GH_TOKEN allowed to read ("last") or
write ("record") deployments.
TEXT
  exit 64
}

[[ $# -ge 2 ]] || usage
action="$1"
environment="$2"
[[ "$environment" =~ ^[a-z0-9-]+$ ]] || fail "the environment name must use lowercase letters, digits and hyphens"

require_commands gh jq
repository="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"
[[ -n "${GH_TOKEN:-}" ]] || fail "GH_TOKEN is required"

case "$action" in
  last)
    [[ $# -eq 2 ]] || usage
    deployments="$(gh api --method GET "repos/$repository/deployments" -f "environment=$environment" -F per_page=30 \
      --jq '.[] | "\(.id) \(.sha)"')"
    while read -r id sha; do
      [[ -n "$id" ]] || continue
      state="$(gh api --method GET "repos/$repository/deployments/$id/statuses" -F per_page=1 --jq '.[0].state // ""')"
      if [[ "$state" == "success" ]]; then
        printf '%s\n' "$sha"
        exit 0
      fi
    done <<< "$deployments"
    ;;
  record)
    [[ $# -ge 3 && $# -le 4 ]] || usage
    sha="$3"
    url="${4:-}"
    [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail "the commit must be a full 40-character lowercase git SHA"
    id="$(jq -n --arg ref "$sha" --arg environment "$environment" \
      '{ref: $ref, environment: $environment, auto_merge: false, required_contexts: [], description: "Deployed by the release pipeline"}' |
      gh api --method POST "repos/$repository/deployments" --input - --jq .id)"
    [[ "$id" =~ ^[0-9]+$ ]] || fail "GitHub did not create the deployment for $sha"
    jq -n --arg url "$url" '{state: "success", auto_inactive: true} + (if $url == "" then {} else {environment_url: $url} end)' |
      gh api --method POST "repos/$repository/deployments/$id/statuses" --input - > /dev/null
    echo "==> recorded $sha as the last deployment of $environment"
    ;;
  *)
    usage
    ;;
esac
