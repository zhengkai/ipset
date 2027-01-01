#!/usr/bin/env bash
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git init --quiet --bare "$dir/origin"
git init --quiet -b master "$dir/repo"
mkdir "$dir/repo/scripts"
cp scripts/{pages,publish}.sh "$dir/repo/scripts/"
cp -R web "$dir/repo/"
cd "$dir/repo"
git remote add origin "$dir/origin"
export GITHUB_OUTPUT="$dir/outputs"
check_publish() {
  local indexes=$1 pages=$2
  shift 2
  : >"$GITHUB_OUTPUT"
  scripts/publish.sh "$@"
  printf 'indexes=%s\npages=%s\n' "$indexes" "$pages" | cmp - "$GITHUB_OUTPUT"
}
echo private >source
git add source
git -c user.name=test -c user.email=test@example.com commit -qm 'chore: 初始化测试仓库'
mkdir -p build/{raw,data/providers}
for f in build/raw/{apnic,afrinic,arin,lacnic,ripencc}.txt build/data/{ipv4.bin,ipv6.bin,provider.bin,asn4.bin,asn6.bin,country.mmdb} \
  build/data/providers/{aws,google,cloudflare,microsoft,openai,netflix,alibaba,tencent}.txt \
  build/data/providers/{china-telecom,china-unicom,china-mobile,cernet,cstnet,china-tietong,chinabtn}.txt \
  build/data/providers/ipset-providers.zip; do
  echo placeholder > "$f"
done
echo '{"legacy":false,"ipv4":{"ranges":1},"ipv6":{"ranges":1}}' >build/data/manifest.json
echo obsolete >build/data/obsolete
echo obsolete >web/obsolete
for n in {1..12}; do
  echo "$n" >build/raw/apnic.txt
  echo "$n" >build/data/ipv4.bin
  check_publish true true
  rm -f build/data/obsolete web/obsolete
done
raw=$(git rev-parse origin/raw)
data=$(git rev-parse origin/data)
pages=$(git rev-parse origin/pages)
for branch in raw data pages; do
  [[ $(git log -1 --format=%s "origin/$branch") == "chore: 更新 $branch 分支快照（"*' UTC）' ]]
done
check_publish false false
[[ $raw == "$(git rev-parse origin/raw)" && $data == "$(git rev-parse origin/data)" ]]
[[ $pages == "$(git rev-parse origin/pages)" ]]
[[ $(git rev-list --count origin/pages) == 1 ]]
git cat-file -e origin/pages:.nojekyll
git show origin/pages:index.html | cmp web/index.html -
for file in obsolete country.mmdb source; do
  if git cat-file -e "origin/pages:$file" 2>/dev/null; then exit 1; fi
done

# Website-only updates must work without any local raw or compiled data.
rm -rf build
echo 'updated' >web/index.html
check_publish false true --pages-only
check_publish false false --pages-only
[[ $(git show origin/pages:index.html) == updated ]]
[[ $(git rev-list --count origin/pages) == 1 ]]
for file in ipv4.bin ipv6.bin provider.bin asn4.bin asn6.bin manifest.json providers; do
  [[ $(git rev-parse "origin/pages:$file") == "$(git rev-parse "origin/data:$file")" ]]
done
[[ $raw == "$(git rev-parse origin/raw)" && $data == "$(git rev-parse origin/data)" ]]
[[ $(git rev-list --count origin/raw) == 10 && $(git rev-list --count origin/data) == 1 ]]
[[ $(git show origin/raw~9:apnic.txt) == 3 && $(git show origin/data:ipv4.bin) == 12 ]]
[[ $(git ls-tree --name-only origin/data | wc -l) == 8 ]]
[[ $(git ls-tree --name-only origin/raw | wc -l) == 5 ]]
[[ $(git ls-files) == source ]]

# A new raw snapshot or MMDB alone should not deploy either service.
mkdir -p build/{raw,data}
git archive origin/raw | tar -x -C build/raw
git archive origin/data | tar -x -C build/data
pages=$(git rev-parse origin/pages)
echo fresh >build/raw/apnic.txt
check_publish false false
[[ $raw != "$(git rev-parse origin/raw)" && $data == "$(git rev-parse origin/data)" ]]
echo changed >build/data/country.mmdb
check_publish false false
[[ $data != "$(git rev-parse origin/data)" && $pages == "$(git rev-parse origin/pages)" ]]
echo refreshed >build/data/providers/aws.txt
check_publish false true
for file in provider.bin ipv6.bin asn4.bin asn6.bin; do
  echo changed >"build/data/$file"
  check_publish true true
done
