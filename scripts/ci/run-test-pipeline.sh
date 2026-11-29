#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VENV_BIN="$ROOT/apps/backend/venv/bin"
if [ -x "$VENV_BIN/python" ]; then
  export PATH="$VENV_BIN:$PATH"
fi

step() {
  printf '\n\033[1m==> %s\033[0m\n' "$1"
}

step "Governance (zero comments, READMEs)"
"$ROOT/scripts/ci/governance-checks.sh"

step "Backend lint (ruff)"
"$ROOT/scripts/ci/backend-lint.sh"

step "Backend tests (pytest)"
(cd "$ROOT/apps/backend" && python -m pytest -q)

step "Frontend lint, typecheck, tests and build"
"$ROOT/scripts/ci/frontend-checks.sh"

printf '\n\033[32mAll local checks passed.\033[0m\n'
