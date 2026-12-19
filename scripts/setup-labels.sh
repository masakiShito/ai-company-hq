#!/usr/bin/env bash
# 組織運用に必要なラベルを作成する（既存なら更新）
set -euo pipefail

if (( $# > 1 )); then
  echo "Usage: bash scripts/setup-labels.sh [project-name]" >&2
  exit 1
fi

project_name="${1-hq}"
project_json="$(npm run -s project -- "$project_name")"
repo="$(node -e '
const input = [];
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => input.push(chunk));
process.stdin.on("end", () => process.stdout.write(JSON.parse(input.join("")).repo));
' <<< "$project_json")"

create() {
  gh label create "$1" --repo "$repo" --color "$2" --description "$3" --force
}

create "status:todo"              "ededed" "未着手"
create "status:in-progress"       "1d76db" "Codexが実装中"
create "status:review"            "fbca04" "レビュー待ち"
create "status:changes-requested" "d93f0b" "差し戻し中"
create "status:approved"          "0e8a16" "承認済み・社長のマージ待ち"
create "status:question"          "cc317c" "社長の回答待ち"
create "status:escalated"         "b60205" "自動解決不可・社長の判断が必要"

echo "labels ready"
