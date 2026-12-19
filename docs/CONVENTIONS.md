# 開発規約（PM・エンジニア・レビュアー共通）

## 適用範囲

本社の `CLAUDE.md`・`AGENTS.md` とこの文書にある仕事の進め方は、台帳に登録した全案件に適用する。
案件側の `docs/CONVENTIONS.md` は、その案件の技術スタック、テスト方法、コード規約、案件固有の決まりを定める。本社の規約に追加はできるが、緩めることはできない。矛盾する場合は本社を優先する。

案件側に `docs/CONVENTIONS.md` がない場合は推測で開発せず、規約を作る Issue を先に立てる。

以下の「ブランチ・コミット」「作成者マーカー」「完了の定義」は全案件に適用する。「技術スタック」「コマンド」「コード規約」は本社（`hq`）だけに適用する。

## 技術スタック（本社だけ）

- ランタイム：Node.js 22 以上
- 言語：TypeScript（strict, ESM）
- 実行：`tsx`
- テスト：Vitest
- lint / format：ESLint + Prettier
- GitHub へのアクセス：`gh` CLI（`gh api`）。トークンをコードに埋め込まない
- LLM 呼び出し：`claude -p`（Claude Code のヘッドレスモード）

## コマンド（本社だけ）

| 用途 | コマンド |
|------|----------|
| 依存インストール | `npm ci` |
| テスト | `npm test` |
| lint | `npm run lint` |
| 型チェック | `npm run typecheck` |

初回の Issue でこれらのスクリプトが `package.json` に用意されること。

## ブランチ・コミット

- ブランチ：`feat/<issue番号>-<短い説明>` / `fix/<issue番号>-<短い説明>`
- コミット：Conventional Commits（`feat:` `fix:` `test:` `refactor:` `docs:` `chore:`）
- worktree：案件解決結果の `<worktreeRoot>/<issue番号>`（本社からの相対位置は `../wt/<案件>/<issue番号>`）

## 作成者マーカーの形式

PM・エンジニア・レビュアーが作成する Issue・PR・コメントは、本文末尾に次の HTML コメント形式で作成者を記載する。

- PM：`<!-- ai-company:actor=pm -->`
- エンジニア：`<!-- ai-company:actor=engineer -->`
- レビュアー：`<!-- ai-company:actor=reviewer -->`

作成者マーカーのない Issue・PR・コメントは、社長が作成したものとみなす。

## コード規約（本社だけ）

- `any` 禁止。外部入力（GitHub API のレスポンス、LLM の出力）は zod で検証する
- 関数は単一責任。1ファイル300行を目安に分割
- 公開関数にはテストを書く。GitHub API や `claude -p` はモックしてテストする
- エラーは握りつぶさない。ログか呼び出し元へ伝播

## 完了の定義（Definition of Done）

- [ ] 受け入れ条件をすべて満たす
- [ ] テスト・lint・型チェックが通る
- [ ] 新しいロジックにテストがある
- [ ] PR 本文に変更内容と確認方法が書かれている
