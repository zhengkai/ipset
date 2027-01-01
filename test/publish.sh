#!/usr/bin/env bash
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git init --quiet --bare "$dir/origin"
git init --quiet -b master "$dir/repo"
mkdir "$dir/repo/scripts"
cp scripts/{pages,publish}.sh "$dir/repo/scripts/"
cp -R web data .github "$dir/repo/"
cd "$dir/repo"
git config user.name test
git config user.email test@example.com
git remote add origin "$dir/origin"
export GITHUB_OUTPUT="$dir/outputs"
check_publish() {
  local indexes=$1 pages=$2
  shift 2
  : >"$GITHUB_OUTPUT"
  scripts/publish.sh "$@"
  printf 'indexes=%s\npages=%s\n' "$indexes" "$pages" | cmp - "$GITHUB_OUTPUT"
}
git commit -q --allow-empty -m 'chore: 初始化 data 分支'
root=$(git rev-parse HEAD)
echo private >source
git add source
git commit -qm 'chore: 生成旧版数据快照'
# Migrate a reader of the previous two-commit data branch.
git push -q origin HEAD:refs/heads/data
git --git-dir="$dir/origin" symbolic-ref HEAD refs/heads/data
git clone -q --single-branch "$dir/origin" "$dir/reader"
[[ $(git -C "$dir/reader" branch --show-current) == data ]]
git add .github
git commit -qm 'ci: 加入工作流'
mkdir -p build/{raw,data/providers,data/bin}
cp data/README.md build/data/
for f in build/raw/{apnic,afrinic,arin,lacnic,ripencc}.txt build/data/country.mmdb \
  build/data/bin/{ipv4,ipv6,provider,asn4,asn6}.bin build/data/{ipv4,ipv6,provider,asn4,asn6}.json \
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
  echo "$n" >build/data/bin/ipv4.bin
  check_publish true true
  if [[ $n == 1 ]]; then
    config=$(git rev-parse origin/data^)
    [[ $(git rev-parse "$root^{tree}") == "$(git mktree </dev/null)" ]]
    [[ $(git ls-tree --name-only "$config") == .github ]]
    [[ $(git rev-parse "$config:.github") == "$(git rev-parse HEAD:.github)" ]]
  fi
  [[ $(git rev-list --count origin/data) == 3 && $(git rev-parse origin/data^^) == "$root" ]]
  [[ $(git rev-parse origin/data^) == "$config" ]]
  git diff --exit-code HEAD origin/data -- .github
  git -C "$dir/reader" pull -q --rebase
  [[ $(git -C "$dir/reader" rev-parse HEAD) == "$(git rev-parse origin/data)" ]]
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
git show origin/data:README.md | cmp data/README.md -
for file in obsolete country.mmdb README.md source bin {ipv4,ipv6,provider,asn4,asn6}.json; do
  if git cat-file -e "origin/pages:$file" 2>/dev/null; then exit 1; fi
done

# Website-only updates must work without any local raw or compiled data.
rm -rf build
echo 'updated' >web/index.html
check_publish false true --pages-only
check_publish false false --pages-only
[[ $(git show origin/pages:index.html) == updated ]]
[[ $(git rev-list --count origin/pages) == 1 ]]
for file in manifest.json providers; do
  [[ $(git rev-parse "origin/pages:$file") == "$(git rev-parse "origin/data:$file")" ]]
done
for key in ipv4 ipv6 provider asn4 asn6; do
  [[ $(git rev-parse "origin/pages:$key.bin") == "$(git rev-parse "origin/data:bin/$key.bin")" ]]
  git cat-file -e "origin/data:$key.json"
  if git cat-file -e "origin/data:$key.bin" 2>/dev/null; then exit 1; fi
done
[[ $raw == "$(git rev-parse origin/raw)" && $data == "$(git rev-parse origin/data)" ]]
[[ $(git rev-list --count origin/raw) == 10 && $(git rev-list --count origin/data) == 3 ]]
[[ $(git show origin/raw~9:apnic.txt) == 3 && $(git show origin/data:bin/ipv4.bin) == 12 ]]
[[ $(git ls-tree --name-only origin/data | wc -l) == 11 ]]
git archive origin/data ':(glob)**/*.bin' manifest.json | tar -tf - >"$dir/previous"
for key in ipv4 ipv6 provider asn4 asn6; do
  grep -Fxq "bin/$key.bin" "$dir/previous"
done
[[ $(git ls-tree --name-only origin/raw | wc -l) == 5 ]]
git diff --cached --exit-code

# A new raw snapshot or MMDB alone should not deploy either service.
mkdir -p build/{raw,data}
git archive origin/raw | tar -x -C build/raw
git archive origin/data | tar -x -C build/data
pages=$(git rev-parse origin/pages)
echo fresh >build/raw/apnic.txt
check_publish false false
[[ $raw != "$(git rev-parse origin/raw)" && $data == "$(git rev-parse origin/data)" ]]
echo '更新说明' >>build/data/README.md
check_publish false false
[[ $(git diff --name-only "$data" origin/data) == README.md ]]
[[ $(git rev-parse origin/data^) == "$config" && $pages == "$(git rev-parse origin/pages)" ]]
data=$(git rev-parse origin/data)
echo changed >build/data/country.mmdb
check_publish false false
[[ $data != "$(git rev-parse origin/data)" && $pages == "$(git rev-parse origin/pages)" ]]
data=$(git rev-parse origin/data)
echo '[]' >build/data/ipv4.json
check_publish false false
[[ $data != "$(git rev-parse origin/data)" && $pages == "$(git rev-parse origin/pages)" ]]
echo refreshed >build/data/providers/aws.txt
check_publish false true
for file in provider.bin ipv6.bin asn4.bin asn6.bin; do
  echo changed >"build/data/bin/$file"
  check_publish true true
done

# Only a change to committed configuration should replace the second commit.
echo '# 更新配置' >>.github/workflows/test.yml
git commit -qam 'ci: 更新测试工作流'
check_publish false false
[[ $(git rev-parse origin/data^) != "$config" && $(git rev-parse origin/data^^) == "$root" ]]
[[ $(git ls-tree --name-only origin/data^) == .github ]]
git diff --exit-code HEAD origin/data^ -- .github
git diff --exit-code HEAD origin/data -- .github
git -C "$dir/reader" pull -q --rebase
[[ $(git -C "$dir/reader" rev-parse HEAD) == "$(git rev-parse origin/data)" ]]
