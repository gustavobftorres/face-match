#!/usr/bin/env bash
set -euo pipefail
if [[ -x venv/bin/uvicorn ]]; then
    export PATH="$PWD/venv/bin:$PATH"
fi
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --workers 1 \
    --timeout-keep-alive "${UVICORN_TIMEOUT_KEEP_ALIVE:-5}"
