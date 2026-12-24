---
description: 案件のPRをレビューし、承認・差し戻し・マージ判定をする
argument-hint: "[案件] <PR番号>"
---

引数を判別します。第1引数が数字だけ、または引数なしなら案件を `hq` とし、第1引数を PR 番号とします。それ以外は第1引数を案件名、第2引数を PR 番号とします。

最初に本社の checkout で `npm run -s project -- <案件>` を実行し、案件を解決してください。worktree から解決してはいけません。解決に失敗したら何も変更せず停止します。解決後、PR 番号が数字でない、または余分な引数がある場合は使い方を示して停止します。これにより案件名の誤記を引数省略として扱いません。以後の `gh` には `--repo <repo>`、`git` には `git -C <path>` を必ず指定します。

1. 案件を fetch し、`git -C <worktree> log --oneline HEAD..origin/main` に出力があれば「main の取り込み」を先に行う（下記）。その後、`reviewer` subagent に案件の解決結果とレビューを依頼する。代打が実装した PR では、代打の subagent とは別に新しく起動する。レビューコメントにレビューした head SHA を記録させる
2. 判定に応じて紐づく Issue のラベルを更新する
   - APPROVE：worktree でテスト・lint・型チェックが通ったことを確認し、CI を `gh pr checks <PR番号> --repo <repo> --watch` で待つ（チェックがなければスキップ）。失敗時は REQUEST_CHANGES と同じ扱いにする。成功後、本社 checkout の main で `git -C <本社path> pull --ff-only origin main` を行い、未変更かつ `origin/main` と一致することを確認して、そこで `npm run -s merge-gate -- <案件> <PR番号>` を実行する。出力の `headSha` がレビューコメントに記録した head SHA と違えば、マージせず現在の head を再レビューする
     - 終了コード 0（auto）：`gh pr view <PR番号> --repo <repo> --json headRefName,headRefOid` で PR のブランチと head SHA を取得する。レビューに使った `<worktreeRoot>/<Issue番号>` に未コミットの変更がなく、HEAD が `headRefOid` と一致することを確認してから worktree を削除する。一致しなければ削除もマージもせず報告する。本社 checkout が引き続き最新・未変更であることを確認し、そこから `npm run -s merge-pr -- <案件> <PR番号>` だけでマージする。結果は次のとおり扱う
       - 終了コード 0：後処理へ進む
       - 終了コード 3：`git -C <案件path> worktree add <worktreeRoot>/<Issue番号> <PRのブランチ>` で worktree を作り直し、president と同じ扱いにする
       - 終了コード 1：`gh pr view <PR番号> --repo <repo>` で状態を確認する。マージ済みなら後処理へ進む。未マージなら同じコマンドで worktree を作り直し、エラーを Issue に記録して停止する
       - 後処理：Issue の close を確認して案件を fetch し、上で確認した PR のブランチを `git -C <案件path> branch -D <PRのブランチ>` で削除して、「マージ完了（判断理由の要約）」を Issue にコメントする
     - 終了コード 3（president）：`status:approved` を付け、worktree は残す。何が終わったかと、社長がこの PR をマージする必要があることを先に短く報告する
     - 終了コード 1（エラー）：マージせず、エラーを Issue に記録して停止する
   - REQUEST_CHANGES：PR 上の、1行目が `判定: REQUEST_CHANGES` のコメント数で差し戻し回数を数える
     - 3回未満：`status:changes-requested` を付ける。`<logDirectory>/prompt-<Issue番号>-fix<回数>.md` に元の Issue 本文、Issue の最新の `設計決定:` コメントの全文、「必須の指摘」の全文、本社 `AGENTS.md` の全文、本社 `docs/CONVENTIONS.md` の「ブランチ・コミット」「作成者マーカー」「完了の定義」、案件名、repo、worktree、ブランチ、`.claude/agents/pm.md` と同じ完了条件を書く。本社 checkout の `scripts/codex-run.sh <案件> <Issue番号> <worktreeの絶対パス> <指示ファイル>` で同じ worktree に修正させる（同じブランチへの追加コミット・push、force push 禁止）。Codex がエラーで止まったら、`.claude/agents/pm.md` の「代打への引き継ぎ」に従う。修正後、再度この手順でレビューする
     - 3回目：`status:escalated` を付けて停止し、経緯を要約して報告

## main の取り込み

同時に進めた PR は、単独でテストが通っても、先にマージされた変更と合わせると壊れることがある。そのため、main が進んでいたら取り込んでからレビューとマージをする。

1. `gh pr update-branch <PR番号> --repo <repo>` で main を取り込み、`git -C <worktree> pull --ff-only origin <PRのブランチ>` で worktree を合わせる。rebase と force push は使わない
2. 競合したら、エンジニアに `origin/main` をマージして競合を解消させる（差し戻しの回数には数えない）。同じ PR で2回競合したら `status:escalated` を付ける
3. head SHA が変わるので、以前の APPROVE は無効になる。レビュー済みの PR なら、`reviewer` に「取り込みで増えた差分」と「合わせた状態でのテスト・lint・型チェック」を確認させ、新しい head SHA で判定コメントを出し直す

マージ判定の直前にも案件を fetch し、main が進んでいたらこの手順に戻る。

社長がチャットでこの PR 1件を明示的に「マージして」と承認した場合だけ、`gh pr merge <PR番号> --repo <repo> --squash --delete-branch --match-head-commit <承認時のhead SHA>` を PM が代行できる。承認は紐づく Issue にコメントで記録する。この操作は `.claude/settings.json` の自動許可に加えない。実行時の権限確認は通常どおり受け、拒否されたら別の方法で回避せず社長に報告する。
