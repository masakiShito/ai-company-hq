---
description: 案件の todo を、設計相談 → 実装 → レビューで最大3件ずつ同時に処理する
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
2. 依存先がすべて close（マージ済み）の Issue を番号の小さい順に最大3件選ぶ（残りの処理件数を超えない）。なければ終了
3. **準備**：選んだ Issue ごとに `/dev` の手順1〜4を行い、worktree を用意する
4. **設計相談**：`.claude/commands/design.md` の手順で、まとめて相談する。`status:question` になった Issue は外す
5. **組分け**：各 `設計決定:` の「変更予定ファイル」を比べ、次に当てはまる Issue は同じ組に入れない。番号の小さい方を先の組にする
   - 同じファイルを変更する（依存パッケージの定義と lockfile も含む）
   - 片方の変更が、もう片方の前提を変える
   - どちらかの変更予定ファイルがはっきりしない
   - テストが同じ固定ポートや同じ保存先を使い、同時に動かすと干渉する（案件の `docs/CONVENTIONS.md` とテスト設定で確かめる）
6. **実装**：組ごとに `scripts/codex-parallel.sh` で同時に実装させる。1件だけの組もこれでよい。後の組は、前の組のレビューが終わってから、最新の main を取り込んで始める
7. **代打**：`handoff=claude` の Issue は、`.claude/agents/pm.md` の「代打への引き継ぎ」に従って `backup-engineer` に任せる。1件の失敗でほかの Issue を止めない。複数あれば、Issue ごとに別の subagent を同時に起動してよい
8. **レビューとマージ**：`/review` の手順で行う。最初のレビューは同時に進めてよいが、main の取り込み・マージ判定・マージは番号の小さい順に1件ずつ行う
   - auto の PR は専用コマンドでマージし、マージで依存が解けた Issue を次の候補にする
   - president の PR は `status:approved` のまま残し、その PR に依存しない次の Issue を選ぶ。待機中の PR と同じファイルを変更する Issue は、マージされるまで始めない
   - 準備や設計相談をしたが実装を始めずに見送る Issue は、ラベルを `status:todo` に戻し、理由を Issue にコメントする。worktree と `設計決定:` は残し、次に着手するときに使う。同じ `/run` の中では、見送った理由がなくなるまで選び直さない
9. 件数上限に達したら終了。実装を始めていない Issue が残っていれば、手順8と同じように `status:todo` に戻す

Codex が時間切れ（124）以外のエラーで2件続けて `handoff=claude` になったら、認証切れや利用上限とみなす。その `/run` の間は Codex を呼ばず、残りを最初から `backup-engineer` に任せ、最後に報告する（`CLAUDE.md` の代打の条件の3つ目。手順は `.claude/agents/pm.md` の「代打への引き継ぎ」）。残りの設計相談は、`design.md` の Codex が相談できない場合の手順で行う。

終了時、以下を表で報告する：
- マージした PR（Issue 番号・タイトル）
- 社長のマージ待ち PR（Issue 番号・PR 番号・理由）
- 代打が実装した PR と、Codex が止まった理由
- question / escalated で止まった Issue とその理由
- 未着手の todo（準備だけして見送った Issue は、その理由も書く）

社長のマージ待ち以外に進められる Issue がなくなった場合は、待機中の PR 一覧を報告して終了する。
Codex 以外でエラー（CLI失敗・`gh` の認証切れ等）が起きたら、その Issue に状況をコメントして次へ進む。同じエラーが2回続いたら全体を停止する。
