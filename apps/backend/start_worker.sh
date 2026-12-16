#!/usr/bin/env bash
set -euo pipefail
if [[ -x venv/bin/celery ]]; then
    export PATH="$PWD/venv/bin:$PATH"
fi
exec celery -A app.core.celery_app worker --loglevel=info "$@"
