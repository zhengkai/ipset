#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
data=${1:-build/data}
rm -rf build/pages
mkdir -p build/pages
cp web/* "$data"/{ipv4.bin,ipv6.bin,provider.bin,manifest.json} build/pages/
touch build/pages/.nojekyll
