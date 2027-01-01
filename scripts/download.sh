#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p build
stage=$(mktemp -d build/download.XXXXXXXX)
trap 'rm -rf "$stage"' EXIT

fetch() {
  local name=$1 primary=$2 mirror=$3 file="$stage/$1.txt"
  local url attempt=0 rc header
  # Switch hosts on the first timeout. Keep four attempts within the CI budget.
  for url in "$primary" "$mirror" "$primary" "$mirror"; do
    attempt=$((attempt + 1))
    echo "[$name] attempt $attempt/4 GET $url"
    if curl --fail --location --proto '=https' --connect-timeout 15 --max-time 90 \
        --write-out "%{stderr}[$name] HTTP %{http_code} ip=%{remote_ip} bytes=%{size_download} dns=%{time_namelookup}s connect=%{time_connect}s tls=%{time_appconnect}s total=%{time_total}s\n" \
        --output "$file" "$url"; then
      if header=$(grep -m1 -E "^2[0-9.]*[|]${name}[|]" "$file"); then
        echo "[$name] downloaded $url header=$header"
        return 0
      fi
      echo "[$name] empty response or missing registry header from $url" >&2
      rc=1
    else
      rc=$?
      echo "[$name] curl exit $rc for $url" >&2
    fi
    if ((attempt < 4)); then
      sleep "$attempt"
    fi
  done
  echo "[$name] download failed after $attempt attempts ($primary and $mirror)" >&2
  return "$rc"
}

apnic=https://ftp.apnic.net/stats
ripe=https://ftp.ripe.net/pub/stats
fetch afrinic https://ftp.afrinic.net/pub/stats/afrinic/delegated-afrinic-latest \
  "$ripe/afrinic/delegated-afrinic-latest"
fetch apnic "$apnic/apnic/delegated-apnic-latest" \
  "$ripe/apnic/delegated-apnic-latest"
fetch arin https://ftp.arin.net/pub/stats/arin/delegated-arin-extended-latest \
  "$apnic/arin/delegated-arin-extended-latest"
fetch lacnic https://ftp.lacnic.net/pub/stats/lacnic/delegated-lacnic-latest \
  "$ripe/lacnic/delegated-lacnic-latest"
fetch ripencc "$ripe/ripencc/delegated-ripencc-latest" \
  "$apnic/ripe-ncc/delegated-ripencc-latest"

previous=build/raw
if git show-ref --verify --quiet refs/remotes/origin/raw; then
  previous="$stage/.previous"
  mkdir "$previous"
  git archive refs/remotes/origin/raw | tar -x -C "$previous"
fi
go run ./cmd/providers -out "$stage" -previous "$previous"
rm -rf "$stage/.previous"

rm -rf build/raw
mv "$stage" build/raw
echo 'Prepared all registries and provider snapshots in build/raw'
