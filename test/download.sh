#!/usr/bin/env bash
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
mkdir "$dir/scripts" "$dir/bin"
cp scripts/download.sh "$dir/scripts/"
cd "$dir"
export PATH="$dir/bin:$PATH"
echo '#!/bin/sh' >bin/sleep
cat >bin/curl <<'MOCK'
#!/usr/bin/env bash
set -eu
while [[ $1 != --output ]]; do shift; done
file=$2
url=$3
name=$(basename "$file" .txt)
case "$MODE:$url" in
  fail:*|fallback:https://ftp.afrinic.net/*)
    echo "curl: (28) Connection timed out" >&2
    exit 28 ;;
  fallback:https://ftp.arin.net/*)
    echo '<html>unavailable</html>' >"$file"
    exit 0 ;;
esac
printf '2.3|%s|123|3|20270101|20270101|+0000\n' "$name" >"$file"
MOCK
git init -q
cat >bin/go <<'MOCK'
#!/usr/bin/env bash
[[ $1 == run && $2 == ./cmd/providers && $3 == -out && -s $4/apnic.txt && $5 == -previous && $6 == build/raw ]]
MOCK
chmod +x bin/*
MODE=fallback scripts/download.sh >trace 2>&1
cat trace
grep -Fq '[afrinic] curl exit 28' trace
grep -Fq '[afrinic] attempt 2/4 GET https://ftp.ripe.net/pub/stats/afrinic/delegated-afrinic-latest' trace
grep -Fq '[arin] attempt 2/4 GET https://ftp.apnic.net/stats/arin/delegated-arin-extended-latest' trace
for name in afrinic apnic arin lacnic ripencc; do
  grep -Fq "[$name] downloaded" trace
  grep -Fq "2.3|$name|" "build/raw/$name.txt"
done
echo previous >build/raw/afrinic.txt
status=0
MODE=fail scripts/download.sh >trace 2>&1 || status=$?
[[ $status == 28 && $(grep -c 'attempt .* GET' trace) == 4 ]]
grep -Fq '[afrinic] download failed after 4 attempts' trace
grep -Fxq previous build/raw/afrinic.txt
