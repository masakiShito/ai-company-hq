---
description: 案件のPRをレビューし、承認・差し戻し・マージ判定をする
argument-hint: "[案件] <PR番号>"
---

引数を判別します。第1引数が数字だけ、または引数なしなら案件を `hq` とし、第1引数を PR 番号とします。それ以外は第1引数を案件名、第2引数を PR 番号とします。

最初に本社の checkout で `npm run -s project -- <案件>` を実行し、案件を解決してください。worktree から解決してはいけません。解決に失敗したら何も変更せず停止します。解決後、PR 番号が数字でない、または余分な引数がある場合は使い方を示して停止します。これにより案件名の誤記を引数省略として扱いません。以後の `gh` には `--repo <repo>`、`git` には `git -C <path>` を必ず指定します。

1. `reviewer` subagent に案件の解決結果とレビューを依頼
2. 判定に応じて紐づく Issue のラベルを更新する
   - APPROVE：CI を `gh pr checks <PR番号> --repo <repo> --watch` で待つ（チェックがなければスキップ）。失敗時は REQUEST_CHANGES と同じ扱いにする。成功後、本社 checkout の main で `git -C <本社path> pull --ff-only origin main` を行い、未変更かつ `origin/main` と一致することを確認して、そこで `npm run -s merge-gate -- <案件> <PR番号>` を実行する
     - 終了コード 0（auto）：レビューに使った `<worktreeRoot>/<Issue番号>` を先に削除する。本社 checkout が引き続き最新・未変更であることを確認し、そこから `npm run -s merge-pr -- <案件> <PR番号>` だけでマージする。終了コード 1 なら `gh pr view --repo <repo>` で状態を確認し、マージ済みでブランチ削除だけ失敗した場合は後処理を続け、それ以外は停止する。Issue の close を確認し、案件を fetch して「マージ完了（判断理由の要約）」をコメントする
     - 終了コード 3（president）：`status:approved` を付け、worktree は残す。何が終わったかと、社長がこの PR をマージする必要があることを先に短く報告する
     - 終了コード 1（エラー）：マージせず、エラーを Issue に記録して停止する
   - REQUEST_CHANGES：PR 上の、1行目が `判定: REQUEST_CHANGES` のコメント数で差し戻し回数を数える
     - 3回未満：`status:changes-requested` を付ける。`<logDirectory>/prompt-<Issue番号>-fix<回数>.md` に元の Issue 本文と「必須の指摘」の全文、本社 `AGENTS.md` の全文を書き、本社 checkout の `scripts/codex-run.sh <案件> <Issue番号> <worktreeの絶対パス> <指示ファイル>` で同じ worktree に修正させる（同じブランチへの追加コミット・push、force push 禁止）。修正後、再度この手順でレビューする
     - 3回目：`status:escalated` を付けて停止し、経緯を要約して報告

社長がチャットでこの PR 1件を明示的に「マージして」と承認した場合だけ、`gh pr merge <PR番号> --repo <repo> --squash --delete-branch --match-head-commit <承認時のhead SHA>` を PM が代行できる。承認は紐づく Issue にコメントで記録し、この例外操作は自動許可を求めずに実行する。
