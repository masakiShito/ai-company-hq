# AI Company HQ

Claude Code（PM・レビュアー）と Codex（エンジニア）だけで開発する会社の本社。
わが社の最初の仕事は、わが社の社内報を作ること。

```
社長: 織田家康（人間）
   │ 要件                              ▲ president の PR をマージ
   ▼                                   │
PM: 竹中官兵衛（Claude Code）       レビュアー: 大岡三成（Claude Code）
   │ Issue                             ▲ PR        │ 差し戻し（最大3回）
   ▼                                   │           ▼
エンジニア: 藤堂秀吉（Codex）  ─────────┘     藤堂秀吉が普請し直す
                                         │
                          auto の PR は判定後に PM がマージ
```

| 役割 | 名前 | 中の人 | 名の由来 |
|------|------|--------|----------|
| 社長 | 織田家康 | 人間 | 信長が始め、家康が仕上げる |
| PM | 竹中官兵衛 | Claude Code | 竹中半兵衛 × 黒田官兵衛 |
| エンジニア | 藤堂秀吉 | Codex | 墨俣一夜城の秀吉 × 築城名人・藤堂高虎 |
| レビュアー | 大岡三成 | Claude Code | 大岡越前 × 石田三成 |

Codex がエラーで止まったときは、Claude Code が代打のエンジニアとして続きを引き取ります。レビューとマージの条件は変わりません。

## 創業時のルール

このリポジトリの最初のコミットに含まれるのは、規約・社員名簿・要件書だけ。
**実装コードは1行も人間が書かない。** 以降のコードはすべて AI 社員の PR として入る。

## 社内報システム

`company.config.json` で指定した GitHub リポジトリから Issue、PR、コメント、レビューなどの活動を収集し、日報と月刊社内報を Markdown で生成します。日付と月の集計は `Asia/Tokyo` 基準です。

集計値と出来事候補はコードで計算し、Claude Code には検証済みの facts だけを渡します。生成後も Issue / PR 番号を facts と照合し、存在しない番号を含む社内報の出力を防ぎます。

### 必要な環境

- Node.js 22 以上
- GitHub CLI（`gh`）と、対象リポジトリを読み取れるアカウントでの認証
- Claude Code（`claude`）と認証済みのアカウント

セットアップ前に各コマンドを確認してください。

```bash
node --version
gh auth status
claude --version
```

### インストール

リポジトリのルートで、lockfile に従って依存パッケージをインストールします。

```bash
npm ci
```

### 設定

リポジトリのルートにある `company.config.json` を編集します。

```json
{
  "name": "AI Company",
  "timezone": "Asia/Tokyo",
  "repos": ["masakiShito/ai-company-hq"]
}
```

| 項目 | 説明 |
|------|------|
| `name` | 会社名。空文字は指定できません |
| `timezone` | 集計に使うタイムゾーン。現在は `Asia/Tokyo` のみ対応します |
| `repos` | 収集対象のリポジトリ。`owner/name` 形式で 1 件以上指定します |

`repos` に複数のリポジトリを指定する場合は、例えば `"repos": ["owner/repo-a", "owner/repo-b"]` とします。

### 使い方

日報は `YYYY-MM-DD` 形式の日付を指定します。

```bash
npm run newsletter -- daily 2026-11-07
```

月刊社内報は `YYYY-MM` 形式の年月を指定します。

```bash
npm run newsletter -- monthly 2026-11
```

社内報を生成する前に収集・集計結果を確認したい場合は、末尾に `--dry-run` を付けます。facts が JSON で標準出力され、Claude Code の呼び出しと Markdown ファイルの書き込みは行われません。

```bash
npm run newsletter -- daily 2026-11-07 --dry-run
npm run newsletter -- monthly 2026-11 --dry-run
```

GitHub API から取得した生データは `data/raw/` にキャッシュされます。対象期間の終了時刻以降に保存されたキャッシュだけを使い、それより古いエントリは GitHub API から再取得して上書きします。そのため、進行中の期間は常に再取得されます。`--refresh` を指定すると、保存時刻にかかわらずすべてのキャッシュを使わずに再取得します。

### 出力先

| 種類 | 出力先 |
|------|--------|
| 日報 | `issues/daily/<YYYY-MM-DD>.md` |
| 月刊社内報 | `issues/monthly/<YYYY-MM>.md` |

例えば、2026 年 11 月 7 日の日報は `issues/daily/2026-11-07.md`、2026 年 11 月の月刊社内報は `issues/monthly/2026-11.md` に出力されます。

### トラブルシューティング

- `gh` の認証エラーやリポジトリのアクセスエラーになる場合は、`gh auth status` で認証状態を確認し、必要なら `gh auth login` を実行してください。`repos` の `owner/name` と、認証アカウントの読み取り権限も確認します。
- `claude` が見つからない、または認証エラーになる場合は、Claude Code のインストールとログイン状態を確認してください。収集結果だけを確認する場合は `--dry-run` で Claude Code を呼び出さずに実行できます。
- `company.config.json` の読み込みでエラーになる場合は、JSON の構文、必須項目、`Asia/Tokyo` の指定、`owner/name` 形式のリポジトリ名を確認してください。未知の項目も検証エラーになります。
- 生成された本文が facts にない `#番号` を含むと検証エラーになり、1 回だけ自動で再生成します。再生成した本文も検証に失敗した場合は、コマンドが終了コード `1` で停止し、不正確な社内報ファイルは出力しません。`--dry-run` で facts を確認したうえで再実行してください。
- 日付や年月の形式が正しくない場合を含め、コマンドが失敗すると `newsletter:` で始まるエラーを標準エラー出力に表示し、終了コード `1` を返します。

## 開発ワークフローのはじめ方

開発には、社内報システムの実行環境に加えて Codex CLI（`npm i -g @openai/codex` → `codex login`）が必要です。

```bash
bash scripts/setup-labels.sh hq  # 本社のラベル作成
claude                            # 本社で Claude Code を起動
```

Claude Code の中で：

```
/kickoff hq docs/requirements/newsletter.md
/run hq 3
```

マージ担当はレビュー後のマージ判定コマンドの結果で決まります。`auto` は PM が専用コマンドでマージし、`president` は `status:approved` にして社長のマージを待ちます。保護対象を変更する PR は、案件の設定が `auto` でも `president` と判定されます。

## 新しい案件を始める

例として案件名を `hp`、GitHub リポジトリを `masakiShito/hp` とします。案件名は英小文字で始め、英小文字・数字・ハイフンだけを使います。以下は本社リポジトリのルートから上から順に実行します。

### 1. GitHub リポジトリを作成して clone する

GitHub で空のリポジトリを作成し、本社の隣へ clone します。台帳の `path` は本社ルートからの相対パスなので、この場合は `../hp` です。

```bash
gh repo create masakiShito/hp --private
git clone https://github.com/masakiShito/hp.git ../hp
```

worktree は `origin/main` から作られるため、先に `main` の最初のコミットを push します。まず `templates/project/` を案件側へコピーします。

```bash
cp -R templates/project/. ../hp/
```

次に、技術スタックとコマンドが決まっているかによって、次のどちらか一方を行います。

#### 技術スタックとコマンドが決まっている場合

`../hp/AGENTS.md`、`../hp/docs/CONVENTIONS.md`、`../hp/.github/pull_request_template.md` を開き、山括弧（`<...>`）の記入例をすべて案件の実情で置き換えます。`AGENTS.md` には案件固有の情報だけを書きます。`docs/CONVENTIONS.md` の未整備の項目は空欄にせず、「未整備」と整備する Issue を記入してください。

記入後、HTML コメント（`<!-- ... -->`）以外の山括弧が残っていないことを確認します。次のコマンドが何も表示せず、終了コード `1` になれば記入完了です。表示された箇所があれば修正してから再実行します。

```bash
grep -rnE '<[^!>]+>' ../hp/AGENTS.md ../hp/docs ../hp/.github
```

記入完了後に、最初のコミットを作って push します。この空リポジトリへの最初の push は社長が行います。

```bash
git -C ../hp add AGENTS.md docs/CONVENTIONS.md .github/pull_request_template.md
git -C ../hp commit -m "chore: initialize project"
git -C ../hp branch -M main
git -C ../hp push -u origin main
```

#### 技術スタックまたはコマンドが決まっていない場合

未記入の `docs/CONVENTIONS.md` でも「規約がある」と扱われるため、削除します。

```bash
rm ../hp/docs/CONVENTIONS.md
```

`../hp/AGENTS.md` の山括弧をすべて案件の実情で置き換え、案件固有の情報だけを書きます。`../hp/.github/pull_request_template.md` のテスト・lint・型チェックの各山括弧は `未整備（規約作成 Issue で更新）` に置き換えます。規約を作る Issue で、`docs/CONVENTIONS.md` の作成と PR テンプレートのコマンド更新を一緒に行います。

編集後、HTML コメント以外の山括弧が残っていないことを確認します。次のコマンドが何も表示せず、終了コード `1` になれば記入完了です。表示された箇所があれば修正してから再実行します。

```bash
grep -rnE '<[^!>]+>' ../hp/AGENTS.md ../hp/docs ../hp/.github
```

記入完了後に、規約以外の2ファイルだけで最初のコミットを作って push します。この空リポジトリへの最初の push は社長が行います。

```bash
git -C ../hp add AGENTS.md .github/pull_request_template.md
git -C ../hp commit -m "chore: initialize project"
git -C ../hp branch -M main
git -C ../hp push -u origin main
```

台帳登録後に `/kickoff hp <要件>` を実行すると、PM は案件側に規約がないことを検出し、技術スタックと各コマンドを本文に明記した「規約を作る Issue」を先に立てます。要件から決められない項目があれば、Issue を作らず `status:question` で社長に確認します。

### 2. 本社の案件台帳へ登録する

本社の `projects.json` に案件を追加する Issue を作ります。エンジニアが PR を作り、レビュー後のマージ判定で社長のマージ待ちになります。`projects.json` は保護対象なので、`main` へ直接 push しません。

```bash
gh issue create --repo masakiShito/ai-company-hq \
  --title "chore: hpを案件台帳へ登録する" \
  --label status:todo \
  --body $'## やること\n- projects.json に hp（repo: masakiShito/hp、path: ../hp、merge は省略）を追加する\n\n## 受け入れ条件\n- [ ] projects.json の hp が repo: masakiShito/hp、path: ../hp で、merge がない\n- [ ] 既存の hq の項目を変更していない\n- [ ] テスト・lint・型チェックが通る\n\n## マージ後の確認\n社長が本社の main で npm run -s project -- hp を実行し、案件を解決できることを確認する'
claude
```

Claude Code の中で、直前に作成された Issue 番号を指定します。

```
/dev hq <Issue番号>
/review hq <PR番号>
```

レビューを通過すると `status:approved` になります。社長が PR をマージした後、Claude Code を終了して本社の `main` に戻ります。登録する内容は次の形です。

```json
{
  "projects": {
    "hq": {
      "repo": "masakiShito/ai-company-hq",
      "path": ".",
      "merge": "auto"
    },
    "hp": {
      "repo": "masakiShito/hp",
      "path": "../hp"
    }
  }
}
```

`merge` は `auto`（PM がマージ）または `president`（社長がマージ）です。省略時は `president` になるため、新しい案件は省略したまま、社長マージで始めます。台帳の PR がマージされたら、本社の `main` を更新して登録を確認します。

```bash
git switch main
git pull --ff-only origin main
npm run -s project -- hp
```

確認結果には `name`、`repo`、絶対パス、`merge`、案件別の worktree とログの場所が JSON で表示されます。clone 先の `origin` が台帳の `repo` と一致しない場合はエラーになります。

### 3. ラベルを作り、開発を始める

```bash
bash scripts/setup-labels.sh hp
claude
```

Claude Code の中で、案件名を付けて実行します。

```
/kickoff hp <要件または要件書のパス>
/run hp
```

個別に進める場合は `/dev hp <Issue番号>`、`/review hp <PR番号>` を使います。案件名を省略すると本社 `hq` として扱われるため、別案件では明示してください。

### 4. 社内報の対象に追加する

本社の `company.config.json` の `repos` に `masakiShito/hp` を追加する Issue を作り、本社の通常のワークフローで PR にします。

```bash
gh issue create --repo masakiShito/ai-company-hq \
  --title "chore: hpを社内報の対象に追加する" \
  --label status:todo \
  --body $'## やること\n- company.config.json の repos に masakiShito/hp を追加する\n\n## 受け入れ条件\n- [ ] company.config.json の repos に masakiShito/hp がある\n- [ ] 既存の repos の項目を変更していない\n- [ ] テスト・lint・型チェックが通る'
claude
```

Claude Code の中で：

```
/dev hq <Issue番号>
/review hq <PR番号>
```

変更後の `repos` は次の形です。

```json
"repos": ["masakiShito/ai-company-hq", "masakiShito/hp"]
```

この PR がマージされると、以後の社内報に新しい案件の活動が含まれます。

## コマンド

| コマンド                  | 内容                           |
| ------------------------- | ------------------------------ |
| `/kickoff [案件] <要件>`  | 要件を Issue に分解            |
| `/design [案件] <Issue番号>...` | 着手前に Codex とレビュアーが設計を相談（最大3件） |
| `/dev [案件] <Issue番号>` | 設計相談の後、Codex に実装させ PR 作成 |
| `/review [案件] <PR番号>` | レビュー・差し戻し・マージ判定 |
| `/run [案件] [件数]`      | todo を最大3件ずつ同時に自動処理 |

## 構成

```
CLAUDE.md / AGENTS.md         PM・レビュアー / エンジニアの行動規約
docs/CONVENTIONS.md           全案件の共通規約と本社固有の開発規約
docs/requirements/            社長が書く要件書
characters/                   社員名簿（社内報の語り口）
company.config.json           社内報の対象リポジトリ
projects.json                 案件名・リポジトリ・手元のパス・マージ担当の台帳
templates/project/            新しい案件へコピーする文書のひな形
.claude/                      subagent・コマンド・権限設定
scripts/codex-run.sh          エンジニア（Codex）への依頼窓口
scripts/codex-parallel.sh     複数の Issue を同時に依頼する窓口
scripts/setup-labels.sh       案件別のラベル作成
logs/codex/<案件>/            案件別の Codex 指示と実行ログ
../wt/<案件>/<Issue番号>/     案件別の linked worktree
issues/                       発行済みの日報・社内報（AI社員が作る）
```
