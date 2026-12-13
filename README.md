# iCloud Calendar → Discord Bot

Cloudflare WorkersからiCloudカレンダー（CalDAV）を定期確認し、Discordに予定を通知するBotです。

## 現在の機能

- iCloudカレンダーから今後の予定を取得
- 初回実行時は既存の予定を基準データとして登録し、既存予定の通知を抑制
- 新しい予定を検出したときにDiscordへ通知
- 予定開始の約60分前・30分前にリマインド（定期実行間隔や処理遅延により前後します）
- 日本時間20時ごろに翌日の予定一覧を送信
- KVに通知状態を保存

## 公開前の注意

- このリポジトリは、利用者が自分のCloudflare環境へデプロイするためのサンプルです。現状は**1つのWorkerにつき1つのiCloudアカウントと1つのDiscord Webhook**を想定しています。複数ユーザー向けの共有Webサービスではありません。
- iCloudのアプリ用パスワード、Discord Webhook URL、個人の予定、ログなどの秘密情報・個人情報をリポジトリへ登録しないでください。
- 実際の認証情報はCloudflare WorkersのSecretsとして登録します。
- `wrangler.toml` のKV namespace IDは、自分で作成したnamespaceのIDに置き換えてください。
- このプロジェクトは個人開発用のサンプルです。一般公開前に、エラー処理、再試行、データ保持、プライバシー、セキュリティを確認してください。
- ライセンスはまだ指定していません。第三者による利用・改変・再配布を許可したい場合は、公開前に適切なライセンスを選んで `LICENSE` を追加してください。

## 必要なもの

- Cloudflareアカウント
- Node.jsとnpm
- Apple Accountで生成したアプリ用パスワード
- Discordの通知先チャンネルに紐づくWebhook URL

## セットアップ

### 1. リポジトリを取得

```bash
git clone <公開したリポジトリのURL>
cd icloud-discord-bot
npm install
npx wrangler login
```

まだGitHubへ公開していない場合は、このフォルダをローカルで使って構いません。

### 2. KV namespaceを作成

```bash
npx wrangler kv namespace create CALENDAR_STATE
```

コマンド結果に表示されたIDを `wrangler.toml` の `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` と置き換えます。IDは秘密情報ではありませんが、自分のnamespaceのものを使用してください。

### 3. 認証情報をSecretsに登録

以下を1つずつ実行し、プロンプトに従って値を入力します。値をコマンド行に直接書かないでください。

```bash
npx wrangler secret put ICLOUD_EMAIL
npx wrangler secret put ICLOUD_APP_PASSWORD
npx wrangler secret put DISCORD_WEBHOOK_URL
```

`ICLOUD_APP_PASSWORD` には通常のApple Accountパスワードではなく、Appleが発行するアプリ用パスワードを使用します。

### 4. デプロイ

```bash
npm run deploy
```

### 5. 動作ログを確認

```bash
npm run tail
```

初回実行では既存の予定を登録し、通知しない設計です。テストする際は、通知先Discordチャンネルとテスト用予定を確認してください。

## 定期実行

`wrangler.toml` は1分ごとのCron Triggerを設定しています。リマインド判定は5分幅の時間窓を使うため、間隔を広げると通知を逃す可能性があります。Cloudflareの現在のプラン制限と実際の実行状況を確認してください。

## ローカル開発

ローカルで試す場合は `.dev.vars` を作成できますが、実際の認証情報を入れたファイルは絶対にコミットしないでください。`.gitignore` で除外しています。デプロイ環境のSecretsとローカル設定は別々に管理されます。

## 現時点での制限

- 共有サービスとしてのユーザー登録・ログイン機能はありません。
- 1つのWorkerの通知先は1つのDiscord Webhookです。
- 予定の取得対象期間はコード内で過去1日〜未来31日です。
- 定期実行のタイミングや外部サービスの応答状況によって通知時刻が前後する場合があります。
- カレンダーの繰り返し予定、タイムゾーン、終日予定などは実際のカレンダーデータで十分に検証してください。

## 開発方針

まずは個人ごとに自分のCloudflare環境へ導入する方式で安定性を確認し、その後、利用者ごとの認証情報・通知状態を分離した共有サービスへの発展を検討します。
