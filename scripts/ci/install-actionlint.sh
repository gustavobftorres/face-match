#!/usr/bin/env bash
set -euo pipefail

version="1.7.12"
checksum="8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8"
archive="actionlint_${version}_linux_amd64.tar.gz"
destination="${1:?usage: install-actionlint.sh <directory>}"

[[ "$(uname -s)-$(uname -m)" == "Linux-x86_64" ]] || {
  echo "error: this installer only knows the Linux x86_64 release of actionlint" >&2
  exit 1
}

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
curl --fail --silent --show-error --location --output "$work_dir/$archive" \
  "https://github.com/rhysd/actionlint/releases/download/v${version}/${archive}"
echo "${checksum}  ${work_dir}/${archive}" | sha256sum --check --quiet
mkdir -p "$destination"
tar -xzf "$work_dir/$archive" -C "$destination" actionlint
"$destination/actionlint" -version
