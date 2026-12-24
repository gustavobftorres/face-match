#!/usr/bin/env bash
set -euo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  cat >&2 <<'TEXT'
usage: github-gate.sh protected
       github-gate.sh require-green <git sha>
       github-gate.sh wait-ci <git sha> [timeout seconds]
       github-gate.sh latest-green [commits to inspect]

Checks that must hold before a commit of main is deployed without a manual
approval.

  protected     fails unless the main branch requires a pull request with at
                least one approval and the CI Pipeline check, and blocks force
                pushes
  require-green fails unless the CI workflow run of the push of <git sha> to
                main concluded with success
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
  local attempt output
  for attempt in 1 2 3 4; do
    if output="$(gh api --method GET "repos/$repository/actions/workflows/$workflow_file/runs" \
      -f "head_sha=$1" -f event=push -f branch=main -F per_page=20 \
      --jq '[.workflow_runs[] | select(.head_branch == "main" and .event == "push")] | sort_by(.run_number, .run_attempt) | last | if . == null then "missing" elif .status != "completed" then "pending" else (.conclusion // "unknown") end')"; then
      [[ -n "$output" ]] || fail "GitHub returned an empty CI state for $1"
      printf '%s\n' "$output"
      return 0
    fi
    [[ "$attempt" == 4 ]] || sleep "$((attempt * 5))"
  done
  fail "could not read the CI runs of $1 from GitHub after 4 attempts"
}

case "$action" in
  protected)
    [[ $# -eq 0 ]] || usage
    problems="$(gh api --method GET "repos/$repository/rules/branches/main" -F per_page=100 --jq '
      [
        (if any(.[]; .type == "pull_request" and ((.parameters.required_approving_review_count // 0) >= 1)) then empty else "a pull request rule requiring at least one approval" end),
        (if any(.[]; .type == "required_status_checks" and any(.parameters.required_status_checks[]?; .context == "CI Pipeline")) then empty else "the required status check CI Pipeline" end),
        (if any(.[]; .type == "non_fast_forward") then empty else "a block on force pushes" end)
      ] | join("; ")')" || fail "could not read the rules of main from GitHub"
    if [[ -n "$problems" ]]; then
      fail "main is missing: $problems; create the ruleset described in infra/deploy/README.md before deploying from main"
    fi
    echo "==> main requires an approved pull request and the CI Pipeline check, and blocks force pushes"
    ;;
  require-green)
    [[ $# -eq 1 ]] || usage
    sha="$1"
    [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail "the commit must be a full 40-character lowercase git SHA"
    conclusion="$(ci_conclusion "$sha")" || exit 1
    [[ "$conclusion" == "success" ]] ||
      fail "the CI run of the push of $sha to main is $conclusion, not success; only commits that were green on main are deployed"
    echo "==> CI succeeded for $sha"
    ;;
  wait-ci)
    [[ $# -ge 1 && $# -le 2 ]] || usage
    sha="$1"
    timeout_seconds="${2:-3600}"
    [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail "the commit must be a full 40-character lowercase git SHA"
    [[ "$timeout_seconds" =~ ^[0-9]+$ ]] || usage
    deadline=$((SECONDS + timeout_seconds))
    while true; do
      conclusion="$(ci_conclusion "$sha")" || exit 1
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
      conclusion="$(ci_conclusion "$sha")" || exit 1
      if [[ "$conclusion" == "success" ]]; then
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
