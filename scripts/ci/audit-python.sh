#!/usr/bin/env bash
set -euo pipefail

python -m pip install --quiet --upgrade pip pip-audit

SETUPTOOLS_BUILD_PIN_IDS=(
  PYSEC-2025-49
  PYSEC-2026-1918
  PYSEC-2026-3447
  GHSA-xmj3-9gf7-h52w
)

PILLOW_IMAGEMATH_UNFIXED_IDS=(
  CVE-2026-137940
)

ignore_args=()
for vuln in "${SETUPTOOLS_BUILD_PIN_IDS[@]}" "${PILLOW_IMAGEMATH_UNFIXED_IDS[@]}"; do
  ignore_args+=(--ignore-vuln "$vuln")
done

pip-audit --skip-editable --progress-spinner off "${ignore_args[@]}"
