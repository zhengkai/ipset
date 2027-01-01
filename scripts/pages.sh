#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf build/pages
mkdir -p build/pages
cp web/* build/data/{ipv4.bin,ipv6.bin,manifest.json} build/pages/
