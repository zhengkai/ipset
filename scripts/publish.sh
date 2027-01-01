#!/usr/bin/env bash
# Run from the root of the master checkout. Never check out an output branch.
set -euo pipefail
[[ $(git branch --show-current) == master ]] || { echo 'Expected master' >&2; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
case ${1:-} in
  --pages-only)
    branches=(pages)
    data="$work/data"
    mkdir "$data"
    git fetch --no-tags origin refs/heads/data
    git archive FETCH_HEAD bin manifest.json providers | tar -x -C "$data"
    ;;
  '')
    branches=(raw data pages)
    data=build/data
    for file in build/raw/{apnic,afrinic,arin,lacnic,ripencc}.txt build/data/{country.mmdb,README.md} \
      build/data/{ipv4,ipv6,provider,asn4,asn6}.json; do
      test -s "$file"
    done
    ;;
  *) echo "Usage: $0 [--pages-only]" >&2; exit 1 ;;
esac
jq -e '.legacy == false and .ipv4.ranges > 0 and .ipv6.ranges > 0' "$data/manifest.json" >/dev/null
scripts/pages.sh "$data"
for file in build/pages/{index.html,ipv4.bin,ipv6.bin,provider.bin,asn4.bin,asn6.bin}; do
  test -s "$file"
done

export GIT_INDEX_FILE="$work/index"
export GIT_AUTHOR_NAME="github-actions[bot]" GIT_AUTHOR_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
stamp=$(date -u +'%F %T UTC')
git ls-remote --heads origin refs/heads/raw refs/heads/data refs/heads/pages >"$work/refs"
args=()
refs=()
indexes_changed=false
pages_changed=false

# Keep the original empty root and reuse the second commit until .github changes.
data_parent() {
  local tip=$1 config_tree=$2 empty root="" config
  empty=$(git mktree </dev/null)
  if [[ -n "$tip" ]]; then
    root=$(git rev-list --max-parents=0 "$tip")
    if [[ $(git rev-parse "$root^{tree}") != "$empty" ]]; then
      root=""
    fi
  fi
  if [[ -z "$root" ]]; then
    root=$(git commit-tree "$empty" -m "chore: 初始化 data 分支")
  else
    config=$(git show -s --format=%P "$tip")
    if [[ -n "$config" && $(git show -s --format=%P "$config") == "$root" &&
          $(git rev-parse "$config^{tree}") == "$config_tree" ]]; then
      echo "$config"
      return
    fi
  fi
  git commit-tree "$config_tree" -p "$root" -m "ci: 同步 data 分支的 GitHub 配置"
}

# Reparent the nine newest snapshots when pruning; preserve dates and messages.
raw_parent() {
  local tip=$1 parent="" id
  local -a parents=()
  git rev-list --max-count=10 "$tip" >"$work/history"
  if [[ $(wc -l <"$work/history") -lt 10 ]]; then
    echo "$tip"
    return
  fi
  while read -r id; do
    parent=$(git show -s --format=%B "$id" |
      GIT_AUTHOR_DATE=$(git show -s --format=%aI "$id") \
      GIT_COMMITTER_DATE=$(git show -s --format=%cI "$id") \
      git commit-tree "$id^{tree}" "${parents[@]}")
    parents=(-p "$parent")
  done < <(head -n 9 "$work/history" | tac)
  echo "$parent"
}

for branch in "${branches[@]}"; do
  ref="refs/heads/$branch"
  old=$(awk -v ref="$ref" '$2==ref {print $1}' "$work/refs")
  if [[ -n "$old" ]]; then
    git fetch --quiet --no-tags origin "$ref"
    [[ $(git rev-parse FETCH_HEAD) == "$old" ]] || exit 1
  fi
  git read-tree --empty
  parent=""
  if [[ $branch == data ]]; then
    git read-tree --prefix=.github/ HEAD:.github
    config_tree=$(git write-tree)
    parent=$(data_parent "$old" "$config_tree")
    git --work-tree="$PWD/build/data" add --force --all -- . ':(exclude).github'
  else
    git --work-tree="$PWD/build/$branch" add --force --all -- .
  fi
  tree=$(git write-tree)
  if [[ -n "$old" && "$tree" == "$(git rev-parse "$old^{tree}")" ]]; then
    if [[ $branch == raw || $(git show -s --format=%P "$old") == "$parent" ]]; then
      echo "$branch unchanged"
      continue
    fi
  elif [[ $branch == pages ]]; then
    pages_changed=true
  elif [[ $branch == data ]]; then
    if [[ -z "$old" ]] || ! git diff --quiet "$old" "$tree" -- bin/; then
      indexes_changed=true
    fi
  fi
  parents=()
  if [[ $branch == raw && -n "$old" ]]; then
    parent=$(raw_parent "$old")
  fi
  if [[ -n "$parent" ]]; then parents=(-p "$parent"); fi
  commit=$(git commit-tree "$tree" "${parents[@]}" -m "chore: 更新 $branch 分支快照（$stamp）")
  args+=("--force-with-lease=$ref:$old")
  refs+=("$commit:$ref")
done
if ((${#refs[@]})); then
  git push --atomic "${args[@]}" origin "${refs[@]}"
fi
echo "Changed: indexes=$indexes_changed pages=$pages_changed"
if [[ -n ${GITHUB_OUTPUT:-} ]]; then
  printf 'indexes=%s\npages=%s\n' "$indexes_changed" "$pages_changed" >>"$GITHUB_OUTPUT"
fi
