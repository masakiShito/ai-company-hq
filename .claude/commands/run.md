---
description: 案件の todo を dev → review で自動処理する
argument-hint: "[案件] [最大処理件数（省略時20）]"
---

引数を判別します。引数なし、または第1引数が数字だけなら案件を `hq` とし、その数字を最大処理件数（省略時20）とします。それ以外は第1引数を案件名、第2引数を最大処理件数（省略時20）とします。

最初に本社の checkout で `npm run -s project -- <案件>` を実行し、案件を解決してください。worktree から解決してはいけません。解決に失敗したら何も変更せず停止します。解決後、最大処理件数が数字でない、または余分な引数がある場合は使い方を示して停止します。これにより案件名の誤記を引数省略として扱いません。以後の `gh` には `--repo <repo>`、`git` には `git -C <path>` を必ず指定します。

開始時に、社長がマージした PR の残存 worktree とローカルブランチを次の手順で片付ける。この後処理の詳細はここを正とする。

1. `gh issue list --repo <repo> --state all --label status:approved --json number,state` で Issue を取得し、`<worktreeRoot>/<Issue番号>` が残っているものを対象にする
2. worktree のブランチ名を取得し、`gh pr list --repo <repo> --head <ブランチ> --state merged --json number,headRefOid` でマージ済みであることを確認する
3. worktree に未コミットの変更がなく、HEAD が `headRefOid` と一致するときだけ worktree を削除し、`git -C <案件path> branch -D <ブランチ>` でローカルブランチを削除して Issue の状態を整える。PR が未マージ、未コミットの変更がある、または SHA が一致しない場合は残して報告する

ループ：
1. `gh issue list --repo <repo> --label status:todo --json number,body` を取得
2. 依存先がすべて close（マージ済み）の Issue を番号の小さい順に1件選ぶ。なければ終了
3. `/dev` の手順で実装し、`/review` の手順でレビューする
   - auto の PR は専用コマンドでマージし、マージで依存が解けた Issue を次の候補にする
   - president の PR は `status:approved` のまま残し、その PR に依存しない次の Issue を選ぶ
4. 件数上限に達したら終了

終了時、以下を表で報告する：
- マージした PR（Issue 番号・タイトル）
- 社長のマージ待ち PR（Issue 番号・PR 番号・理由）
- question / escalated で止まった Issue とその理由
- 未着手の todo

社長のマージ待ち以外に進められる Issue がなくなった場合は、待機中の PR 一覧を報告して終了する。
途中でエラー（CLI失敗・認証切れ等）が起きたら、その Issue に状況をコメントして次へ進む。同じエラーが2回続いたら全体を停止する。
