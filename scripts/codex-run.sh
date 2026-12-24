#!/usr/bin/env bash
# エンジニア（Codex）に仕事を依頼する唯一の窓口。
# usage: scripts/codex-run.sh [--consult] [<案件>] <issue番号> <worktreeの絶対パス> <指示ファイル>
# ログは logs/codex/<案件>/ に残る（社内報の一次資料）。
#
# --consult：着手前の設計相談。リポジトリは読み取り専用で、コードは変更できない（ログは design-<issue番号>-*.log）
#
# Codex を起動した後の失敗では「HANDOFF: claude」を出力する。代打（Claude Code）が引き取ってよい条件は CLAUDE.md を正とする。
# 引数や worktree の検査で止まった場合（exit 2）と、人が中断した場合は出力しない。
#
# 見張り番：Codex が固まったら自動で打ち切る（exit 124）
#   CODEX_IDLE_TIMEOUT_SEC  ログが更新されないまま待つ上限（既定 1500 秒＝25分）
#     Codex は大きなファイルを書き終えるまでログに何も出さないため、短すぎると作業中に打ち切ってしまう
#   CODEX_TOTAL_TIMEOUT_SEC 全体の上限（既定 3000 秒＝50分）
#   CODEX_EFFORT            推論の深さ（既定 medium）。~/.codex/config.toml の設定より優先する
set -uo pipefail

usage() {
  echo "usage: $0 [--consult] [<案件>] <issue番号> <worktreeの絶対パス> <指示ファイル>" >&2
  exit 2
}

CONSULT=0
if [ "${1:-}" = "--consult" ]; then
  CONSULT=1
  shift
fi

if [ $# -eq 3 ]; then
  PROJECT="hq"
  ISSUE="$1"
  WT="$2"
  PROMPT_FILE="$3"
elif [ $# -eq 4 ]; then
  PROJECT="$1"
  ISSUE="$2"
  WT="$3"
  PROMPT_FILE="$4"
else
  usage
fi

case "$ISSUE" in
  '' | *[!0-9]*)
    echo "Issue 番号は数字で指定してください: $ISSUE" >&2
    exit 2
    ;;
esac

case "$WT" in
  /*) ;;
  *)
    echo "worktree は絶対パスで指定してください: $WT" >&2
    exit 2
    ;;
esac

[ -d "$WT" ] || { echo "worktree が見つかりません: $WT" >&2; exit 2; }
[ -f "$PROMPT_FILE" ] || { echo "指示ファイルが見つかりません: $PROMPT_FILE" >&2; exit 2; }

ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"
if ! PROJECT_JSON="$(cd "$ROOT" && npm run -s project -- "$PROJECT")"; then
  exit 2
fi

json_field() {
  node -e 'const value = JSON.parse(process.argv[1])[process.argv[2]]; if (typeof value !== "string") process.exit(1); process.stdout.write(value)' "$PROJECT_JSON" "$1"
}

if ! PROJECT_PATH="$(json_field path)" || ! LOG_DIR="$(json_field logDirectory)"; then
  echo "案件の解決結果が不正です: $PROJECT" >&2
  exit 2
fi

canonical_directory() {
  (cd "$1" 2>/dev/null && pwd -P)
}

reject_unsupported_path() {
  case "$2" in
    *'"'* | *$'\n'*)
      echo "$1 に引用符または改行を含むパスは指定できません: $2" >&2
      return 1
      ;;
  esac
}

git_common_directory() {
  local repository="$1"
  local common
  if ! common="$(git -C "$repository" rev-parse --git-common-dir 2>/dev/null)"; then
    return 1
  fi
  case "$common" in
    /*) canonical_directory "$common" ;;
    *) canonical_directory "$repository/$common" ;;
  esac
}

if ! WT="$(canonical_directory "$WT")" ||
  ! WORKTREE_ROOT="$(git -C "$WT" rev-parse --show-toplevel 2>/dev/null)" ||
  ! WORKTREE_ROOT="$(canonical_directory "$WORKTREE_ROOT")" ||
  [ "$WORKTREE_ROOT" != "$WT" ]; then
  echo "指定されたパスは Git worktree のルートではありません: $WT" >&2
  exit 2
fi

if ! PROJECT_GIT_COMMON="$(git_common_directory "$PROJECT_PATH")" ||
  ! WORKTREE_GIT_COMMON="$(git_common_directory "$WT")"; then
  echo "Git 共通ディレクトリを確認できません: $WT" >&2
  exit 2
fi

if ! WORKTREE_GIT_DIR="$(git -C "$WT" rev-parse --absolute-git-dir 2>/dev/null)" ||
  ! WORKTREE_GIT_DIR="$(canonical_directory "$WORKTREE_GIT_DIR")"; then
  echo "worktree の Git 管理ディレクトリを確認できません: $WT" >&2
  exit 2
fi

if [ "$WORKTREE_GIT_COMMON" != "$PROJECT_GIT_COMMON" ]; then
  echo "worktree は案件 $PROJECT のリポジトリに属していません: $WT" >&2
  exit 2
fi

if [ "$WORKTREE_GIT_DIR" = "$WORKTREE_GIT_COMMON" ]; then
  echo "案件の本体リポジトリではなく linked worktree を指定してください: $WT" >&2
  exit 2
fi

case "$WORKTREE_GIT_DIR" in
  "$WORKTREE_GIT_COMMON"/*) ;;
  *)
    echo "worktree の Git 管理ディレクトリが共通ディレクトリ内にありません: $WORKTREE_GIT_DIR" >&2
    exit 2
    ;;
esac

RUNTIME_TMP="${TMPDIR:-/tmp}"
if ! reject_unsupported_path "worktree" "$WT" ||
  ! reject_unsupported_path "案件パス" "$PROJECT_PATH" ||
  ! reject_unsupported_path "ログディレクトリ" "$LOG_DIR" ||
  ! reject_unsupported_path "Git 共通ディレクトリ" "$WORKTREE_GIT_COMMON" ||
  ! reject_unsupported_path "Git 管理ディレクトリ" "$WORKTREE_GIT_DIR" ||
  ! reject_unsupported_path "一時ディレクトリ" "$RUNTIME_TMP" ||
  ! reject_unsupported_path "指示ファイル" "$PROMPT_FILE"; then
  exit 2
fi

mkdir -p "$LOG_DIR"
LOG_PREFIX="issue"
[ "$CONSULT" -eq 1 ] && LOG_PREFIX="design"
LOG="$LOG_DIR/${LOG_PREFIX}-${ISSUE}-$(date +%Y%m%d-%H%M%S).log"
IDLE_LIMIT="${CODEX_IDLE_TIMEOUT_SEC:-1500}"
EFFORT="${CODEX_EFFORT:-medium}"
TOTAL_LIMIT="${CODEX_TOTAL_TIMEOUT_SEC:-3000}"
POLL_INTERVAL="${CODEX_POLL_INTERVAL_SEC:-15}"
TERMINATION_GRACE="${CODEX_TERMINATION_GRACE_SEC:-5}"

# linked worktree の lock は許可しつつ、Git の参照先を変えられる制御ファイルと
# 後続の Git 実行に影響する hooks と config は読み取り専用にする。
# 一時ディレクトリは従来の workspace-write と同様に書き込みを許可する。
# 設計相談では worktree と Git の管理領域も読み取り専用にする。
if ! FILESYSTEM_PERMISSIONS="$(node -e '
const quote = JSON.stringify;
const repositoryAccess = process.argv[5] === "1" ? "read" : "write";
const entries = new Map([
  [":root", "read"],
  [process.argv[1], repositoryAccess],
  [process.argv[2], repositoryAccess],
  [process.argv[3], repositoryAccess],
  [`${process.argv[2]}/hooks`, "read"],
  [`${process.argv[2]}/config`, "read"],
  [`${process.argv[2]}/config.worktree`, "read"],
  [`${process.argv[3]}/commondir`, "read"],
  [`${process.argv[3]}/gitdir`, "read"],
  [`${process.argv[3]}/config.worktree`, "read"],
  ["/tmp", "write"],
  [process.argv[4], "write"],
]);
process.stdout.write(`{${[...entries].map(([key, value]) => `${quote(key)}=${quote(value)}`).join(",")}}`);
' "$WT" "$WORKTREE_GIT_COMMON" "$WORKTREE_GIT_DIR" "$RUNTIME_TMP" "$CONSULT")"; then
  echo "Codex のファイル権限を組み立てられませんでした" >&2
  exit 2
fi

echo "LOG: $LOG"

CAFFEINATE_PID=""
PID=""
CAFFEINATE_COMMAND="${CODEX_CAFFEINATE_COMMAND:-caffeinate}"
cleanup() {
  if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
    kill -TERM -- "-$PID" 2>/dev/null || true
    sleep "$TERMINATION_GRACE"
    if kill -0 "$PID" 2>/dev/null; then
      kill -KILL -- "-$PID" 2>/dev/null || true
    fi
  fi
  if [ -n "$PID" ]; then
    wait "$PID" 2>/dev/null || true
  fi
  if [ -n "$CAFFEINATE_PID" ] && kill -0 "$CAFFEINATE_PID" 2>/dev/null; then
    kill "$CAFFEINATE_PID" 2>/dev/null || true
  fi
  if [ -n "$CAFFEINATE_PID" ]; then
    wait "$CAFFEINATE_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

# Codex を独立したプロセスグループで起動し、子プロセスごと止められるようにする
set -m
codex exec \
  --cd "$WT" \
  --strict-config \
  -c default_permissions=codex-run \
  -c "permissions.codex-run.filesystem=$FILESYSTEM_PERMISSIONS" \
  -c permissions.codex-run.network.enabled=true \
  -c model_reasoning_effort="$EFFORT" \
  "$(cat "$PROMPT_FILE")" < /dev/null > "$LOG" 2>&1 &
PID=$!
set +m

if command -v "$CAFFEINATE_COMMAND" >/dev/null 2>&1; then
  "$CAFFEINATE_COMMAND" -i -w "$PID" &
  CAFFEINATE_PID=$!
fi

START=$(date +%s)
LAST_CHANGE=$START
LAST_SIZE=0
REASON=""

while kill -0 "$PID" 2>/dev/null; do
  sleep "$POLL_INTERVAL"
  NOW=$(date +%s)
  SIZE=$(wc -c < "$LOG" | tr -d ' ')
  if [ "$SIZE" != "$LAST_SIZE" ]; then
    LAST_SIZE=$SIZE
    LAST_CHANGE=$NOW
  fi
  if [ $((NOW - LAST_CHANGE)) -ge "$IDLE_LIMIT" ]; then
    REASON="ログが $((IDLE_LIMIT / 60)) 分間更新されなかった"
    break
  fi
  if [ $((NOW - START)) -ge "$TOTAL_LIMIT" ]; then
    REASON="全体の上限 $((TOTAL_LIMIT / 60)) 分に達した"
    break
  fi
done

if [ -n "$REASON" ]; then
  kill -TERM -- "-$PID" 2>/dev/null
  sleep "$TERMINATION_GRACE"
  kill -KILL -- "-$PID" 2>/dev/null
  wait "$PID" 2>/dev/null
  echo "EXIT: 124"
  echo "TIMEOUT: $REASON ため、Codex を打ち切った"
  echo "----- ログ末尾 40 行 -----"
  tail -n 40 "$LOG"
  echo "HANDOFF: claude"
  exit 124
fi

wait "$PID"
STATUS=$?
echo "EXIT: $STATUS"
echo "----- 最終出力（ログ末尾 60 行） -----"
tail -n 60 "$LOG"
[ "$STATUS" -eq 0 ] || echo "HANDOFF: claude"
exit "$STATUS"
