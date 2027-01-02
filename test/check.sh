#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
go test ./...
go vet ./...
shellcheck scripts/*.sh test/*.sh
test/download.sh
test/publish.sh
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp -R test/fixtures "$stage/raw"
i=0
for name in afrinic apnic arin lacnic ripencc; do
  i=$((i+1))
  cat >"$stage/raw/$name.txt" <<RAW
2|$name|123|5|20261231|20261231|+0000
$name|*|ipv4|*|3|summary
$name|*|ipv6|*|2|summary
$name|CN|ipv4|10.0.$i.3|10|20261231|assigned
$name||ipv4|10.0.$i.13|1|20261231|reserved
$name|CN|ipv4|203.0.113.$((i*32))|32|20261231|allocated
$name|US|ipv6|2001:db8:$i::|48|20261231|allocated|ext
$name|CN|ipv6|2001:db8:${i}0::|48|20261231|allocated
RAW
done
go run ./cmd/ipset -raw "$stage/raw" -out "$stage/data" -epoch 1700000000
# Old gzip snapshots must produce identical data and keep the previous clock.
gzip -n "$stage/raw/ris/IPv4" "$stage/raw/ris/IPv6"
go run ./cmd/ipset -raw "$stage/raw" -out "$stage/same" -previous "$stage/data" -epoch 1800000000
diff -qr "$stage/data" "$stage/same"
gzip -d "$stage/raw/ris/IPv4.gz" "$stage/raw/ris/IPv6.gz"
# Change a provider label without changing prefix counts or the file size.
sed -i 's/us-east-1/us-west-1/g' "$stage/raw/aws/ip-ranges.json"
go run ./cmd/ipset -raw "$stage/raw" -out "$stage/changed" -previous "$stage/data" -epoch 1800000000
jq -e '.updated == (1800000000 | todateiso8601)' "$stage/changed/manifest.json" >/dev/null
IPSET_DATA="$stage/data" node --test test/*.test.mjs
node test/pages.mjs "$stage/data"
node --check worker/index.mjs
if [[ ${GITHUB_ACTIONS:-} == true ]] || command -v google-chrome >/dev/null; then
  node test/browser.mjs "$stage/data"
fi
