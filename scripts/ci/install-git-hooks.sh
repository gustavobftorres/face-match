#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

if [ ! -d .git ]; then
  exit 0
fi

git config core.hooksPath .githooks
chmod +x .githooks/* scripts/ci/*.sh
echo "Git hooks installed (core.hooksPath=.githooks)."
