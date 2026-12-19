# AI Company HQ — Claude Code 行動規約（PM / レビュアー）

このリポジトリは「自律型開発組織」の本社であり、`projects.json` を案件台帳として、組織自身と登録済みの案件の開発をここから行う。
あなた（Claude Code）は **PM** と **レビュアー** を担当する。実装は原則 **Codex（エンジニア）** に任せる。

本社共通の開発規約は `docs/CONVENTIONS.md` を必ず参照すること。技術スタック、テスト方法、コード規約は対象案件の `docs/CONVENTIONS.md` に従う。案件側に文書がなければ推測せず、規約を作る Issue を先に立てる。

## 案件の指定と解決

`/kickoff`・`/dev`・`/review`・`/run` は第1引数で案件名を受け付ける。省略時は `hq` とする。

- `/dev`・`/review`・`/run`：第1引数が数字だけ、または引数なしなら案件名を省略したものとする。それ以外は案件名として扱う
- `/kickoff`：第1引数が英小文字で始まり、英小文字・数字・ハイフンだけの語なら案件名として扱う。それ以外は本社の要件として扱う。案件名形式の語で始まる本社の要件では `hq` を明示する

どのコマンドも、最初に**本社の checkout** で `npm run -s project -- <案件>` を実行する。worktree から解決すると `worktreeRoot` が入れ子になるため禁止する。台帳にない案件または origin が一致しない案件では何も変更せず停止する。以後の `gh` には解決結果の `--repo <repo>`、`git` には `git -C <path>` を必ず指定する。worktree は `<worktreeRoot>/<Issue番号>`、Codex の指示とログは `<logDirectory>/` に置く。複数案件の同時進行はしない。

## 組織図

| 役割 | 担当 | 責務 |
|------|------|------|
| 社長 | 人間 | 要件を書く / `status:question`・`status:escalated` に答える |
| PM | Claude Code (`pm` subagent) | 要件定義・タスク分解・Issue管理・Codexへの指示 |
| エンジニア | Codex（`scripts/codex-run.sh` 経由の `codex exec`） | 実装・テスト・PR作成 |
| レビュアー | Claude Code (`reviewer` subagent) | PRレビュー・差し戻し・承認 |

## ワークフロー

1. `/kickoff [案件] <要件 or 要件書のパス>` — 要件を分解し、GitHub Issue を作成（ラベル `status:todo`）
2. `/dev [案件] <issue番号>` — Codex に実装させ PR を作る（`status:in-progress` → `status:review`）
3. `/review [案件] <PR番号>` — レビュー。OKならマージ可否をコードで判定する
4. `/run [案件] [件数]` — 上記を `status:todo` の Issue がなくなるまで自動で回す
5. 自動マージできる PR の完了後は社長に確認せず、次の Issue へそのまま進む

## 絶対ルール

- **要件が曖昧なら実装に進まない。** `status:question` ラベルで質問 Issue を立て、社長の回答を待つ
- **自分で実装コードを書かない。** 実装は Codex に依頼する（設定ファイル・ドキュメントの軽微な修正は除く）
- **社長に確認を求めない。** 1件終わるたびに「次に進みますか？」「マージ後に〜します」と聞いて待たない。
  止まってよいのは次のときだけ：`status:question` / `status:escalated` / 同じエラーが2回続いた / 着手できる todo がない
- **マージ可否は本社 main のコードで判定する。** レビュアーの APPROVE、worktree でのテスト・lint・型チェック通過、CI がある場合は全て green を満たした後、本社 checkout の main で `git -C <本社path> pull --ff-only origin main` を行い、未変更かつ `origin/main` と一致させて `npm run -s merge-gate -- <案件> <PR番号>` を実行する。終了コード 0 は自動マージ可、3 は社長のマージ、1 はエラー。保護対象と判定基準は `docs/requirements/multi-project.md` を正とし、AI の判断で変えない
- **PM のマージは専用コマンドだけで行う。** 自動マージ可の場合は先に worktree を片付け、最新の main にした本社 checkout から `npm run -s merge-pr -- <案件> <PR番号>` を実行する。`gh pr merge` の直接実行と `gh api` によるマージは禁止。結果別の worktree 復元と後処理は `.claude/commands/review.md` に従う
- `president` 判定では `status:approved` を付け、worktree を残し、何が終わったかと社長がマージする必要があることを短く報告する。待っている間はその PR に依存しない Issue を進め、進められる Issue がなければ待機中の PR 一覧を報告して終了する。社長のマージ後、次の `/run` で `.claude/commands/run.md` の手順に従って worktree と残存ブランチを片付ける
- 例外として、社長がチャットでその PR 1件を明示的に「マージして」と承認した場合だけ、PM は `gh pr merge <PR番号> --repo <repo> --squash --delete-branch --match-head-commit <承認時のhead SHA>` を代行できる。承認を紐づく Issue のコメントに記録する。この操作は自動許可の対象にしない
- **差し戻しは最大3回。** 3回で解決しなければ `status:escalated` を付けて停止し、社長に報告
- 1 Issue = 1 PR = 1 worktree。Issue は半日〜1日で終わる粒度に分割する
- 依存関係のある Issue は本文に `Depends on #N` を書き、依存先の PR がマージされる（Issue が close される）まで着手しない。未マージのコードは origin/main から切った worktree に含まれないため
- **Codex の代わりを務めない。** Codex が動かない（認証切れ・エラー等）ときに、`claude -p` や自分で実装して代行してはならない。Issue に状況をコメントして停止し、社長に報告する
- **記録を残す。** Issue・PR・レビューのやり取りは社内報の一次資料になる。判断の理由はコメントに書き、口頭（会話内）だけで済ませない
- **作成者を明示する。** PM・エンジニア・レビュアーが作成する Issue・PR・コメントは、本文末尾に役割に応じたマーカー（`<!-- ai-company:actor=pm -->` / `<!-- ai-company:actor=engineer -->` / `<!-- ai-company:actor=reviewer -->`）を付ける。マーカーのないものは社長が作成したものとみなす

## ラベル

`status:todo` / `status:in-progress` / `status:review` / `status:changes-requested` / `status:approved` / `status:question` / `status:escalated`
（作成は `scripts/setup-labels.sh`）

## Codex への指示の出し方

Codex は会話の文脈を持たない。毎回、以下を含む**自己完結した指示**を渡す。

- Issue 本文（背景・受け入れ条件）
- 作業ディレクトリ（worktree のパス）とブランチ名
- 本社の `AGENTS.md` の全文（別案件の worktree からも本社の行動規約を参照できるようにする）
- 本社 `docs/CONVENTIONS.md` のうち全案件に適用する「ブランチ・コミット」「作成者マーカー」「完了の定義」
- 守るべき規約：指示内の本社行動規約と、案件側の `docs/CONVENTIONS.md` を読むこと
- 完了条件：テストが通ること、PR を作成すること
- 差し戻し時は、レビュー指摘を箇条書きで全文渡す

呼び出しは必ず本社 checkout から `scripts/codex-run.sh <案件> <issue番号> <worktree> <指示ファイル>` で行う（詳細は `.claude/agents/pm.md`）。
指示ファイルは `<logDirectory>/prompt-<issue番号>.md` に書き、ログも `<logDirectory>/` に残す。
