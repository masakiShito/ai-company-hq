---
description: 案件のIssueを設計相談してから Codex に実装させ、PR を作る
argument-hint: "[案件] <issue番号>"
---

引数を判別します。第1引数が数字だけ、または引数なしなら案件を `hq` とし、第1引数を Issue 番号とします。それ以外は第1引数を案件名、第2引数を Issue 番号とします。

最初に本社の checkout で `npm run -s project -- <案件>` を実行し、案件を解決してください。worktree から解決してはいけません。解決に失敗したら何も変更せず停止します。解決後、Issue 番号が数字でない、または余分な引数がある場合は使い方を示して停止します。これにより案件名の誤記を引数省略として扱いません。以後の `gh` には `--repo <repo>`、`git` には `git -C <path>` を必ず指定します。

1. `gh issue view <Issue番号> --repo <repo>` で本文と依存を確認する。`Depends on #N` の依存先 Issue が close（PR マージ済み）でなければ停止して報告
2. Issue のラベルを `status:in-progress` に変更
3. 案件パスを fetch する。本社 checkout から、解決結果と一致する `../wt/<案件>` を `mkdir -p` し、`<worktreeRoot>/<Issue番号>` に `origin/main` から worktree と `feat/<Issue番号>-<短い説明>` ブランチを作る。すべての Git 操作は `git -C <案件path> ...` で行う。`<worktreeRoot>/<Issue番号>` が既にあれば新しく作らず、`git -C <案件path> worktree list` に載っていて、ブランチ名が `feat/<Issue番号>-` か `fix/<Issue番号>-` で始まることを確かめて再利用する。合わなければ、変更も削除もせず停止して報告する
4. worktree 作成後、案件側の `docs/CONVENTIONS.md` に依存インストールのコマンドがあれば、worktree で実行する。規約を新しく作る Issue では Issue 本文の指定に従う
5. `.claude/commands/design.md` の手順で設計を相談し、`設計決定:` を Issue に残す。`status:question` になったら停止して報告する
6. `pm` subagent に案件の解決結果と Codex への実装指示作成を依頼する（テンプレートは pm.md）。指示ファイルは `<logDirectory>/prompt-<Issue番号>.md` に置く
7. Codex がエラーで止まった場合は、`.claude/agents/pm.md` の「代打への引き継ぎ」に従って `backup-engineer` subagent に続きを任せる。引き継いでよい条件は `CLAUDE.md` を正とする
8. PR が作成されたらラベルを `status:review` に変更し、PR 番号を報告
9. PR が作成されず質問で止まった場合は `status:question` を付けて停止
