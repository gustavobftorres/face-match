#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

python scripts/ci/check_no_comments.py
node scripts/ci/check-no-comments.mjs
python scripts/ci/check_readmes.py
