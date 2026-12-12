# AI News Collector

[English](README.md) | [日本語](README.ja.md)

少数の明示した公式AIリリース原典から、LLMを使わず変更を収集します。
新しい**手動の差分クローラ**と、既存のニュース収集・Notion・要約・ゲート付きサイトの
ワークフローが共存しています。既存の定期処理はこのクローラへ**未切替**です。
従来の経路は、保持した[旧運用リファレンス](docs/legacy-operation.md)を参照してください。

## 用途と非対象

差分クローラは OpenAI Python SDK Releases、Ollama Releases、Claude Code 公式変更履歴を
読みます。初回全量を出力せず、意味のあるアンカーを含む原典URLを保持し、公開日と観測日時を
分け、次回以降の追加・更新を出力します。要約・順位付け・発行・通知・旧バックログの移行や、
モデル/APIの課金設定の変更は行いません。

自分が観測した原典の項目を重複排除します。独立した朝刊との意味比較や、異なる原典間の
重複ゼロを保証する仕組みではありません。朝刊へ自動的に送る処理もありません。

## 前提と初回セットアップ

Node **26.15.0 LTS** と npm **12.2.3** を使用します。ランタイムは
[.node-version](.node-version) と [.mise.toml](.mise.toml) に記録しています。
チェックサムを固定した actionlint/gitleaks の導入は現在 Linux x64 が対象です。
他の環境は未検証です。インストールと原典の取得には公開ネットワークが必要ですが、
この試行にAPIキー・モデルのアカウント・有料サービスは不要です。

Node 26.15.0 を選択した後、リポジトリのルートで実行します。

```bash
npm ci --prefix tools --ignore-scripts --no-audit
export PATH="$PWD/tools/node_modules/.bin:$PATH"
node --version # v26.15.0
npm --version  # 12.2.3
npm ci --ignore-scripts --no-audit
npm ci --prefix web --ignore-scripts --no-audit
npm run setup:tools
npm run hooks:install
```

全インストールでコミット済みlockfileを使います。`--no-audit` は導入と必須の監査を
分けるためで、検証時の監査を無効にしません。依存のライフサイクルスクリプトは実行しません。
`setup:tools` は公式配布のSHA256を照合してから、Git管理外の `.tools/bin` に展開します。
fixture検証のために `.env` をコピーしたり、認証情報を渡したりする必要はありません。

## 有料APIなしで動く最小例

```bash
npm run collect:diff -- --state .runtime/diff-trial/state.json
# 後で、同じパスを使って差分を取得:
npm run collect:diff -- --state .runtime/diff-trial/state.json
# 保存済みの実行結果をオフラインで再読込:
npm run collect:diff -- --state .runtime/diff-trial/state.json --replay
```

収集は最大3件の公開GETを行い、再読込は通信しません。各ソースの最初の取得成功は、
**出力差分0件のベースライン**です。初回に失敗して後で回復したソースも同様です。
新しい状態パスは新しいベースラインになり、過去項目の一括取込みにはなりません。
公開日が不明なら `null` のままです。Atomの `updated` を公開日に代用しません。

## 保存データと失敗

既定の保存先は `.runtime/diff/state.json` で、`--state` で変更できます。
継続実行では同じチェックポイントを保持・バックアップしてください。ファイルにはソースの
台帳と実行履歴が入り、原典URL、タイトル・本文、公開日、初回・最新の観測日時、指紋、
追加・更新の `before`/`after` を保持します。台帳と履歴を同じJSONの原子的renameで確定します。

標準出力は各ソースを `baseline`・`ok`・`failed` に分け、重複数・変更数・診断を表示します。
一部ソースが成功しても、失敗があれば終了コードは1です。空・不正なフィードやHTTP障害を
正常な重複として扱いません。ローリングフィードから消えた項目も台帳に残すため、再出現だけで
新着にはなりません。意味のあるアンカーは区別します。GitHub画像URLの署名回転は更新に数えず、
項目の不在から削除イベントを推定することもしません。

再読込は過去の変更・失敗を含む履歴を返し、新しい配信キューではありません。
[データ契約と切替手順](docs/diff-crawler.md)も参照してください。

## hooksの範囲と失敗時の直し方

[AGENTS.md](AGENTS.md) が開発範囲と完了条件を定めます。
三段の検証で[同じ実装](scripts/verify.mjs)を使います。

1. 編集後は `npm run verify:early`。repo内の Codex `PostToolUse` 定義は、対応環境で
   ユーザーが信頼した場合に同じ検証を呼びます。通常の `/hooks` で確認し、信頼確認を
   迂回しないでください。この委任クラウド環境ではローカルcommand hookの自動発火は
   **未確認**なので、明示コマンドが検証済みの代替です。
2. コミット前は、上記で導入したGit hookが**正確なindex**の隔離コピーを検証し、失敗すると
   停止します。未ステージの修正で不良indexを隠せません。実Git hookは検証済みで、
   Codexの自動発火とは別です。
3. 全push/PRでCIが完全な検証とオンライン依存監査を行います。読み取り権限のみで、
   ユーザーの秘密を渡しません。ローカルhookがなくてもCIのゲートは外れません。

hooksはソースを自動修正しません。ファイル・行・理由を読み、修正し、表示されたコマンドで
再検証し、修正をステージしてコミットを再試行してください。整形だけの変更は既存の
フォーマッタを使い、差分を確認します。unsafe fixer、`--no-verify`、失敗無視、監査閾値の
引下げで通さないでください。導入時に変更するのはこのcheckoutのローカル
`core.hooksPath` だけです。別のローカルhookパスがあれば上書きを拒否します。解除は次の通りです。

```bash
git config --local --unset core.hooksPath
```

## ローカルとCIの検証

```bash
npm run verify:early
npm run verify
npm run verify -- --online
```

オフライン検証は、ルート・サイト・Workerの厳格な型検査、ソースlint/整形、Astro/CSS整形、
文書lint、fixtureテスト/ビルド、actionlint、値を伏せる秘密検査を行います。テストでは
明示的にmockしないfetch/HTTP(S)を既定で拒否します。サイトはコミット済みfixtureでビルドし、
元のローカルスナップショットがあれば終了後に復元します。オンライン指定ではさらに、
ルート・web・固定したnpm CLIを**low以上**で監査します。導入・監査には公開ネットワークが
必要ですが、fixtureに認証・モデル呼出し・課金は不要です。

新規locked install後、ローカルで**collector 304件 + Worker 41件**、静的検査、
fixtureの19ページビルドが通過しました。変更履歴fixtureを意図的に壊すと編集後コマンドと
実Gitコミットが停止し、作業ツリーだけの修正では不良indexも停止、修正をステージすると
通過しました。公開原典の取得は10/10/458件を基準化し、再取得では同数を重複と判定、差分0件でした。

**完全なゲートは現在赤です。** ルート・webの監査は0件、npm CLI 12.2.3の同梱依存は
**13パッケージ（high 2・moderate 11）**です。
[PR #23](https://github.com/toru-oizumi/ai-news-collector/pull/23) はドラフトのままです。
[実CI](https://github.com/toru-oizumi/ai-news-collector/actions/runs/48951981067)も、
他の検証が通過した後に同じ監査で失敗しました。オフライン成功は完全な完了を意味しません。
[正確な監査対象と残手順](docs/npm-audit.md)、
[道具の根拠・互換例外・負例の証拠](docs/development-gates.md)を参照してください。

## トラブルシュートと導入

| 症状 | 対応 |
| --- | --- |
| Node/npmの不一致・ツール不足 | 固定バージョンを選び、上記locked bootstrap/setupを再実行します。浮動版を導入しません。 |
| HTTP・解析・空ソースのエラー | 各ソースの診断を確認し、状態を保持して後で再試行します。失敗したソースの初成功は基準化です。 |
| `<state>.lock` が残っている | writerが動いていないことを確認し、状態を保全して、その古いlockディレクトリだけを除いて再試行します。 |
| 状態破損・ソースURLの変更 | 検証済みチェックポイントを復元するか、新しいID/基準化をレビューします。エラーを消すために状態を削除しません。 |
| 作業ツリーを直してもコミットが失敗 | 修正をステージして再試行します。hookが見るのはindexです。 |
| Codex hookがない・未信頼 | `verify:early` を明示実行します。対応クライアントで信頼を確認し、権限確認を迂回しません。 |
| 依存監査の失敗 | プロジェクトとnpm同梱の対象を分け、実際の修正済み互換配布を選び、同じゲートを再実行します。現状の対象は上記リンクに記載しています。 |

切替は手動です。隔離したベースラインを確認し、同じ状態で再取得し、継続実行用に状態を保持した後、
配信先やschedulerの切替を別途レビューします。導入のために既存の予定・通知・バックログ・Notion・
課金操作は変更も実行もしていません。本番連携、既存workflowのartifact復元、非Linux環境、
Codex hookの自動発火は未検証です。旧運用の説明は[旧リファレンス](docs/legacy-operation.md)に
保持しており、その本番コマンドと認証不要の今回の試行を混同しないでください。

## ライセンス

MIT
