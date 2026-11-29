#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../apps/frontend"

npm run lint
npm run typecheck
npm test
npm run build
