#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  cat >&2 <<'TEXT'
usage: github-gate.sh protected
       github-gate.sh wait-ci <git sha> [timeout seconds]
       github-gate.sh latest-green [commits to inspect]

Checks that must hold before a commit of main is deployed without a manual
approval.

  protected     fails unless the main branch requires pull requests and status
                checks and blocks force pushes
  wait-ci       waits for the CI workflow run of the push of <git sha> to main
                and fails unless it concluded with success; exits with 3 when
                the run was cancelled or skipped
  latest-green  prints the newest commit of origin/main whose CI run of the push
                to main concluded with success

Needs GITHUB_REPOSITORY and a token in GH_TOKEN that can read the repository and
its Actions runs.
TEXT
  exit 64
}

[[ $# -ge 1 ]] || usage
action="$1"
shift

require_commands gh git
repository="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"
[[ -n "${GH_TOKEN:-}" ]] || fail "GH_TOKEN is required"
workflow_file="${FACEMATCH_CI_WORKFLOW:-ci.yml}"

ci_conclusion() {
  gh api --method GET "repos/$repository/actions/workflows/$workflow_file/runs" \
    -f "head_sha=$1" -f event=push -f branch=main -F per_page=20 \
    --jq '[.workflow_runs[] | select(.head_branch == "main" and .event == "push")] | sort_by(.run_number, .run_attempt) | last | if . == null then "missing" elif .status != "completed" then "pending" else (.conclusion // "unknown") end'
}

case "$action" in
  protected)
    [[ $# -eq 0 ]] || usage
    rules="$(gh api --method GET "repos/$repository/rules/branches/main" -F per_page=100 --jq '[.[].type] | join(" ")')"
    missing=()
    for rule in pull_request required_status_checks non_fast_forward; do
      [[ " $rules " == *" $rule "* ]] || missing+=("$rule")
    done
    if [[ ${#missing[@]} -gt 0 ]]; then
      fail "main has no active ruleset with: ${missing[*]}; create the ruleset described in infra/deploy/README.md before deploying from main"
    fi
    echo "==> main is protected by: $rules"
    ;;
  wait-ci)
    [[ $# -ge 1 && $# -le 2 ]] || usage
    sha="$1"
    timeout_seconds="${2:-3600}"
    [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail "the commit must be a full 40-character lowercase git SHA"
    [[ "$timeout_seconds" =~ ^[0-9]+$ ]] || usage
    deadline=$((SECONDS + timeout_seconds))
    while true; do
      conclusion="$(ci_conclusion "$sha")"
      case "$conclusion" in
        success)
          echo "==> CI succeeded for $sha"
          exit 0
          ;;
        missing | pending) ;;
        cancelled | skipped)
          echo "==> CI was $conclusion for $sha; a newer commit replaces it"
          exit 3
          ;;
        *) fail "CI concluded with $conclusion for $sha; nothing is deployed" ;;
      esac
      if ((SECONDS >= deadline)); then
        fail "timed out after ${timeout_seconds}s waiting for CI of $sha (last state: $conclusion)"
      fi
      sleep 20
    done
    ;;
  latest-green)
    [[ $# -le 1 ]] || usage
    depth="${1:-20}"
    [[ "$depth" =~ ^[0-9]+$ ]] || usage
    root="$(repository_root)"
    while read -r sha; do
      if [[ "$(ci_conclusion "$sha")" == "success" ]]; then
        printf '%s\n' "$sha"
        exit 0
      fi
    done < <(git -C "$root" rev-list -n "$depth" origin/main)
    fail "none of the last $depth commits of main has a successful CI run"
    ;;
  *)
    usage
    ;;
esac
