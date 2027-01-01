#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
data=${1:-build/data}
rm -rf build/pages
mkdir -p build/pages
cp web/* "$data"/{ipv4.bin,ipv6.bin,provider.bin,asn4.bin,asn6.bin,manifest.json} build/pages/
if ! jq -e '.legacy' "$data/manifest.json" >/dev/null; then
  cp -R "$data/providers" build/pages/
  while read -r file; do
    test -s "build/pages/$file" || { echo "Missing download: $file" >&2; exit 1; }
  done < <(grep -Eo 'providers/[a-z-]+\.(txt|zip)' web/index.html)
fi
touch build/pages/.nojekyll
