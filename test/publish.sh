#!/usr/bin/env bash
set -euo pipefail
script=$PWD/scripts/publish.sh
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git init --quiet --bare "$dir/origin"
git init --quiet -b master "$dir/repo"
cd "$dir/repo"
git remote add origin "$dir/origin"
echo private >source
git add source
git -c user.name=test -c user.email=test@example.com commit -qm initial
mkdir -p build/{raw,data}
for f in build/raw/{apnic,afrinic,arin,lacnic,ripencc}.txt build/data/{ipv4.bin,ipv6.bin,country.mmdb}; do
  echo placeholder > "$f"
done
echo '{"legacy":false,"ipv4":{"ranges":1},"ipv6":{"ranges":1}}' >build/data/manifest.json
echo obsolete >build/data/obsolete
for n in {1..12}; do
  echo "$n" >build/raw/apnic.txt
  echo "$n" >build/data/ipv4.bin
  "$script"
  rm -f build/data/obsolete
done
raw=$(git rev-parse origin/raw)
data=$(git rev-parse origin/data)
"$script"
[[ $raw == "$(git rev-parse origin/raw)" && $data == "$(git rev-parse origin/data)" ]]
[[ $(git rev-list --count origin/raw) == 10 && $(git rev-list --count origin/data) == 1 ]]
[[ $(git show origin/raw~9:apnic.txt) == 3 && $(git show origin/data:ipv4.bin) == 12 ]]
[[ $(git ls-tree --name-only origin/data | wc -l) == 4 ]]
[[ $(git ls-tree --name-only origin/raw | wc -l) == 5 ]]
[[ $(git ls-files) == source ]]
