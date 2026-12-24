#!/usr/bin/env bash
# 同じ案件の複数の Issue を、エンジニア（Codex）へ同時に依頼する。全員が終わるまで待つ。
# usage: scripts/codex-parallel.sh [--consult] <案件> <issue番号>[:<指示ファイル名>] ...
#   worktree は <worktreeRoot>/<issue番号>、指示ファイルは <logDirectory>/ の中から探す
#   指示ファイル名を省略すると prompt-<issue番号>.md
#   CODEX_PARALLEL_MAX  同時に動かす上限（既定 3）
# exit: 0 全件成功 / 1 失敗した Issue がある（RESULT 行で確認） / 2 引数などの誤り（何も起動していない）
# macOS 標準の bash 3.2 で動くように書く
set -uo pipefail

fail() {
  echo "$1" >&2
  exit 2
}

CONSULT=""
if [ "${1:-}" = "--consult" ]; then
  CONSULT="--consult"
  shift
fi
[ $# -ge 2 ] || fail "usage: $0 [--consult] <案件> <issue番号>[:<指示ファイル名>] ..."
PROJECT="$1"
shift

MAX="${CODEX_PARALLEL_MAX:-3}"
case "$MAX" in
  '' | *[!0-9]* | 0) fail "CODEX_PARALLEL_MAX は1以上の数字で指定してください: $MAX" ;;
esac
[ $# -le "$MAX" ] || fail "同時に依頼できるのは ${MAX} 件までです: $# 件"

ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"
RUNNER="$ROOT/scripts/codex-run.sh"
PROJECT_JSON="$(cd "$ROOT" && npm run -s project -- "$PROJECT")" || exit 2

json_field() {
  node -e 'const value = JSON.parse(process.argv[1])[process.argv[2]]; if (typeof value !== "string") process.exit(1); process.stdout.write(value)' "$PROJECT_JSON" "$1"
}
if ! WORKTREE_ROOT="$(json_field worktreeRoot)" || ! LOG_DIR="$(json_field logDirectory)"; then
  fail "案件の解決結果が不正です: $PROJECT"
fi

ISSUES=()
PROMPTS=()
SEEN=" "
for spec in "$@"; do
  issue="${spec%%:*}"
  prompt="prompt-${issue}.md"
  case "$spec" in *:*) prompt="${spec#*:}" ;; esac
  case "$issue" in
    '' | *[!0-9]*) fail "Issue 番号は数字で指定してください: $spec" ;;
  esac
  case "$prompt" in
    '' | */*) fail "指示ファイルは $LOG_DIR の中のファイル名で指定してください: $spec" ;;
  esac
  case "$SEEN" in
    *" $issue "*) fail "同じ Issue を同時に依頼できません: $issue" ;;
  esac
  [ -d "$WORKTREE_ROOT/$issue" ] || fail "worktree が見つかりません: $WORKTREE_ROOT/$issue"
  [ -f "$LOG_DIR/$prompt" ] || fail "指示ファイルが見つかりません: $LOG_DIR/$prompt"
  SEEN="$SEEN$issue "
  ISSUES+=("$issue")
  PROMPTS+=("$prompt")
done

PIDS=()
stop_children() {
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do
    kill -TERM "$pid" 2>/dev/null || true
  done
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do
    wait "$pid" 2>/dev/null || true
  done
}
trap 'stop_children; exit 130' INT
trap 'stop_children; exit 143' TERM HUP

STAMP="$(date +%Y%m%d-%H%M%S)"
OUTPUTS=()
for i in "${!ISSUES[@]}"; do
  output="$LOG_DIR/parallel-${ISSUES[$i]}-$STAMP.out"
  OUTPUTS+=("$output")
  "$RUNNER" ${CONSULT:+"$CONSULT"} "$PROJECT" "${ISSUES[$i]}" "$WORKTREE_ROOT/${ISSUES[$i]}" "$LOG_DIR/${PROMPTS[$i]}" \
    < /dev/null > "$output" 2>&1 &
  PIDS+=("$!")
done

FAILED=0
STATUSES=()
for pid in "${PIDS[@]}"; do
  wait "$pid"
  status=$?
  STATUSES+=("$status")
  [ "$status" -eq 0 ] || FAILED=1
done

for i in "${!ISSUES[@]}"; do
  echo "===== Issue #${ISSUES[$i]} ====="
  cat "${OUTPUTS[$i]}"
done
echo "===== 結果 ====="
for i in "${!ISSUES[@]}"; do
  handoff="no"
  # Codex の出力に紛れた文字列と区別するため、最終行だけを見る
  [ "$(tail -n 1 "${OUTPUTS[$i]}")" = "HANDOFF: claude" ] && handoff="claude"
  [ "${STATUSES[$i]}" -eq 0 ] && handoff="no"
  echo "RESULT: issue=${ISSUES[$i]} exit=${STATUSES[$i]} handoff=$handoff output=${OUTPUTS[$i]}"
done
exit "$FAILED"
