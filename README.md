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
- ライセンスにはMIT Licenseを採用しています。利用・改変・再配布の際は、`LICENSE` に記載された条件に従ってください。

## 必要なもの

- [Cloudflare](https://dash.cloudflare.com/) のアカウント
- [Node.js](https://nodejs.org/ja) とnpm
- Apple Accountと、2ファクタ認証が有効なiCloudアカウント
- Discordサーバーの管理権限、またはWebhookを作成できる権限

## セットアップ

### 1. リポジトリを取得

```bash
git clone <公開したリポジトリのURL>
cd icloud-discord-bot
npm install
npx wrangler login
```

`<公開したリポジトリのURL>` は、GitHubリポジトリのURLに置き換えてください。

### 2. iCloudのアプリ用パスワードを発行

このBotはiCloudカレンダーに接続するため、通常のApple Accountのパスワードではなく、**アプリ用パスワード**を使用します。

1. [Apple Accountの管理ページ](https://account.apple.com/) を開きます。
2. Apple Accountでサインインします。
3. 「サインインとセキュリティ」などの項目から「アプリ用パスワード」を探します。
4. アプリ用パスワードを生成する項目を選択します。
5. 用途が分かる名前（例：`iCloud Discord Bot`）を入力して生成します。
6. 表示されたパスワードをコピーします。

画面の名称や配置は変更される場合があります。項目が見つからない場合は、[Apple公式の説明](https://support.apple.com/ja-jp/102654) を確認してください。

**注意：** アプリ用パスワードは秘密情報です。GitHubのコードやREADMEに記載せず、他人にも共有しないでください。

### 3. DiscordのWebhook URLを取得

Webhookは、BotがDiscordの指定チャンネルにメッセージを送信するために使用します。

1. Discordで通知を送りたいサーバーを開きます。
2. サーバー設定から「連携サービス」などの項目を開きます。
3. 「ウェブフック」を選択します。
4. 新しいWebhookを作成します。
5. Webhookの名前と、通知先チャンネルを設定します。
6. Webhook URLをコピーします。

サーバーやアプリの画面構成によって名称が異なる場合があります。詳しくは[Discord公式のWebhookガイド](https://support.discord.com/hc/ja/articles/228383668-Intro-to-Webhooks) を参照してください。

**注意：** Webhook URLを知っている人は、そのWebhookを通じてメッセージを送信できる可能性があります。URLはパスワードと同様に扱い、公開リポジトリやスクリーンショットに載せないでください。

### 4. KV namespaceを作成

Cloudflare Workersで通知状態を保存するためのKV namespaceを作成します。

```bash
npx wrangler kv namespace create CALENDAR_STATE
```

コマンド結果に表示されたIDをコピーし、`wrangler.toml` の `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` と置き換えてください。

KV namespaceのIDは秘密情報ではありませんが、必ず自分で作成したnamespaceのIDを設定してください。

### 5. 認証情報をSecretsに登録

以下のコマンドを1つずつ実行し、表示される入力プロンプトに従って値を入力します。

```bash
npx wrangler secret put ICLOUD_EMAIL
npx wrangler secret put ICLOUD_APP_PASSWORD
npx wrangler secret put DISCORD_WEBHOOK_URL
```

それぞれ次の値を登録します。

| Secret名 | 登録する値 |
|---|---|
| `ICLOUD_EMAIL` | iCloudカレンダーに接続するApple Accountのメールアドレス |
| `ICLOUD_APP_PASSWORD` | 手順2で発行したアプリ用パスワード |
| `DISCORD_WEBHOOK_URL` | 手順3で取得したWebhook URL |

値をコマンドに直接書かず、入力プロンプトから登録してください。実際の認証情報をソースコードや `.env.example` に書く必要はありません。

### 6. デプロイ

```bash
npm run deploy
```

デプロイが完了したら、次のコマンドで実行ログを確認できます。

```bash
npm run tail
```

初回実行では既存の予定を基準データとして登録し、その予定については新規予定の通知を送りません。動作確認には、テスト用の予定を追加して新規予定通知を確認してください。

### 7. 定期実行

`wrangler.toml` では1分ごとのCron Triggerを設定しています。

リマインドは開始60分前・30分前を対象とし、処理時刻のずれを考慮して5分幅の時間窓で判定します。Cloudflareのプラン制限と実際の実行ログを確認してください。

### ローカル開発

ローカルで試す場合は `.dev.vars` を作成できます。認証情報を含むファイルは絶対にコミットしないでください。`.gitignore` で除外されていることも確認してください。

ローカル開発用の設定と、CloudflareにデプロイしたWorkerのSecretsは別々に管理されます。

## 現時点での制限

- 共有サービスとしてのユーザー登録・ログイン機能はありません。
- 1つのWorkerの通知先は1つのDiscord Webhookです。
- 予定の取得対象期間はコード内で過去1日〜未来31日です。
- 定期実行のタイミングや外部サービスの応答状況によって通知時刻が前後する場合があります。
- カレンダーの繰り返し予定、タイムゾーン、終日予定などは実際のカレンダーデータで十分に検証してください。

## 開発方針

まずは個人ごとに自分のCloudflare環境へ導入する方式で安定性を確認し、その後、利用者ごとの認証情報・通知状態を分離した共有サービスへの発展を検討します。
