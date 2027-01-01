#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p build
stage=$(mktemp -d build/download.XXXXXXXX)
trap 'rm -rf "$stage"' EXIT
fetch() {
  curl --fail --silent --show-error --location --proto '=https' \
    --connect-timeout 15 --max-time 180 --retry 3 --retry-all-errors \
    "$2" -o "$stage/$1.txt"
  test -s "$stage/$1.txt"
}
fetch afrinic https://ftp.afrinic.net/pub/stats/afrinic/delegated-afrinic-latest
fetch apnic https://ftp.apnic.net/stats/apnic/delegated-apnic-latest
fetch arin https://ftp.arin.net/pub/stats/arin/delegated-arin-extended-latest
fetch lacnic https://ftp.lacnic.net/pub/stats/lacnic/delegated-lacnic-latest
fetch ripencc https://ftp.ripe.net/pub/stats/ripencc/delegated-ripencc-latest
rm -rf build/raw
mv "$stage" build/raw
