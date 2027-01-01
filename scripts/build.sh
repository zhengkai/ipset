#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
stage=$(mktemp -d build/compile.XXXXXXXX)
trap 'rm -rf "$stage"' EXIT
go run ./cmd/ipset "$@" -out "$stage/data"
cp data/README.md "$stage/data/"
rm -rf build/data
mv "$stage/data" build/data
