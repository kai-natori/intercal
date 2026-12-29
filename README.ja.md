# Intercal

[English](README.md) · 日本語 · [简体中文](README.zh-CN.md)

**Google カレンダー** と **Apple カレンダー** を同期するアプリです。**Cloudflare Workers** 上で動きます。

誰でも自分用のコピーをデプロイできます。このリポジトリには、実際の OAuth クライアント ID、Cloudflare アカウント ID、Access ドメイン、パスワードは含まれていません。

## できること

- Google カレンダーを OAuth 2.0 で接続する
- Apple カレンダーを iCloud CalDAV で接続する（Apple は第三者ウェブアプリ向けの公開カレンダー OAuth を提供していません）
- 1 人が複数の Google アカウントと複数の Apple アカウントを追加できる
- 各アカウントのカレンダーを表示し、同期するカレンダーを選べる
- 有効にしたすべてのカレンダー間で双方向に同期する
- Google トークンと Apple の App 用パスワードを暗号化して D1 に保存する
- 公開ランディングは `/`、同期ダッシュボードは `/app`、プランは `/plans`
- 日本語 / English / 简体中文 の言語切り替えを表示する。初回はブラウザの言語に従う。手動の選択はブラウザに保存する。ユーザーのカレンダーデータは翻訳しない

## 制限

- Apple は [App 用パスワード](https://appleid.apple.com) が必要です。通常の Apple ID パスワードでは動かず、Sign in with Apple ではカレンダー権限を取得できません。
- トークンと App 用パスワードは `TOKEN_ENCRYPTION_KEY` で暗号化し、**自分の** D1 データベースに保存します。Worker のシークレットと Cloudflare アカウントを保護してください。
- 同期の対象はタイトル、時刻、場所、説明、単純な `RRULE` で、範囲は過去 30 日から先 180 日です。出席者、リマインダー、添付、繰り返しの例外は往復しないことがあります。
- セルフホストのデプロイは Cloudflare Access でサインインします。Intercal のパスワードフォームはありません。
- ホスト型デプロイは無料 / 有料プランを表示できます。価格とチェックアウト URL は所有者が設定するプレースホルダーです。
- ホスト型デプロイでは、各ブラウザが自分の署名付きセッション Cookie を持ちます。

## ワンコマンドデプロイ

```bash
pnpm install
pnpm exec wrangler login
pnpm deploy
```

`pnpm deploy` は次を行います。

1. Wrangler がログイン済みか（または `CLOUDFLARE_API_TOKEN` が設定されているか）を確認する
2. `wrangler.toml` がプレースホルダー ID のままなら D1 データベース `intercal` を作成する
3. UI をビルドする
4. D1 マイグレーションを適用する
5. Worker をデプロイする

その後、シークレットを設定します（値は自分のもの。コミットしないでください）。

```bash
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put TOKEN_ENCRYPTION_KEY   # openssl rand -hex 32
pnpm exec wrangler secret put SESSION_SECRET         # openssl rand -hex 32
```

`wrangler.toml` の `APP_URL` をデプロイ先のオリジン（例: `https://intercal.<your-subdomain>.workers.dev`）に設定し、再度デプロイします。Google Cloud では、次の承認済みリダイレクト URI を追加します。

```text
${APP_URL}/api/auth/google/callback
```

その OAuth クライアントで Google Calendar API を有効にしてください。

API トークンが複数の Cloudflare アカウントを見られる場合は、`CLOUDFLARE_ACCOUNT_ID` も設定します。この値は Cloudflare ダッシュボードから取得します。このリポジトリは値を作りません。

## ローカル開発

```bash
pnpm install
cp .dev.vars.example .dev.vars   # 自分の値を入れる
pnpm exec wrangler d1 migrations apply intercal --local
pnpm build
pnpm exec wrangler dev
```

`http://127.0.0.1:8787` を開きます。UI だけの作業では、`pnpm dev` が `/api` をポート 8787 の Wrangler にプロキシします。

ローカルの Google OAuth には次のリダイレクト URI が必要です。

```text
http://127.0.0.1:8787/api/auth/google/callback
```

## 環境変数と ID

| 名前 | 用途 | シークレットか |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth | 設定値。できれば git に入れない |
| `GOOGLE_CLIENT_SECRET` | Google OAuth のトークン交換 | はい |
| `TOKEN_ENCRYPTION_KEY` | Google トークンと Apple の App 用パスワードを暗号化 | はい |
| `SESSION_SECRET` | セッション Cookie に署名 | はい |
| `APP_URL` | 公開オリジンと OAuth リダイレクト | いいえ |
| `CLOUDFLARE_API_TOKEN` | CI やマシンからのデプロイ | はい |
| `CLOUDFLARE_ACCOUNT_ID` | 必要なときに Cloudflare アカウントを選ぶ | 識別子 |
| D1 `database_id` | `wrangler d1 create intercal` のあと `wrangler.toml` に書く。コミット済みの値はプレースホルダー `00000000-0000-0000-0000-000000000000` | 識別子 |
| Worker 名 | `wrangler.toml` の `intercal` | 名前であり、アカウント ID ではない |
| `DEPLOYMENT_MODE` | `selfhost` または `hosted` | いいえ |
| `CF_ACCESS_TEAM_DOMAIN` | Access のチームドメイン。`your-team.cloudflareaccess.com` | 識別子 |
| `CF_ACCESS_AUD` | Access アプリケーションの audience タグ | 識別子 |
| `BILLING_CHECKOUT_URL` | ホスト型のアップグレードリンク | いいえ |
| `PAID_PLAN_PRICE_LABEL` | ホスト型の有料価格テキスト | いいえ |

Access ドメイン、audience タグ、価格、チェックアウト URL、Cloudflare アカウント ID を作らないでください。

## セルフホスト向け Cloudflare Access

1. Cloudflare Zero Trust で **Self-hosted** の Access アプリケーションを作成する
2. アプリケーションドメインを Worker のホスト名（例: `intercal.<your-subdomain>.workers.dev` または独自ドメイン）にする
3. このコピーを開ける人向けの Allow ポリシーを追加する
4. チームドメインとアプリケーションの Audience (AUD) タグをコピーする
5. Worker に `CF_ACCESS_TEAM_DOMAIN` と `CF_ACCESS_AUD` を設定する。これらの値を作らない
6. `DEPLOYMENT_MODE=selfhost` のままにする

Access はその後 `Cf-Access-Authenticated-User-Email` と `Cf-Access-Jwt-Assertion` を送ります。Intercal はその identity を使います。別のパスワードは求めません。

## デプロイ時の切り替え

`DEPLOYMENT_MODE` がこのコピーの動き方を決めます。

- `selfhost`（既定）: 公開の `/` はランディングページです。ログインは Cloudflare Access で続きます。ホスト型の課金は不要です。Access のチームドメインと audience は、デプロイする人が作成するまで空のままです。
- `hosted`: 公開の `/` はランディングページです。ログインは無料 / 有料向けのブラウザセッションを開きます。このモードはデプロイする人の Cloudflare Access チームを必要としません。

同期ダッシュボードは `/app`、プランは `/plans` です。

## ホスト型プラン

`DEPLOYMENT_MODE=hosted` にすると無料 / 有料画面を表示します。無料はアカウント 2、同期カレンダー 4 までです。有料はアカウント 25、カレンダー 50 までです。セルフホストも同じ 25 / 50 の安全上限を使います。実際のチェックアウトがあるときに `PAID_PLAN_PRICE_LABEL` と `BILLING_CHECKOUT_URL` を設定します。このリポジトリには価格、Stripe キー、課金 ID は含まれていません。ホスト型モードは Cloudflare Access ヘッダーを読みません。

## スタック

- Cloudflare Workers + 静的アセット（`wrangler.toml`）
- セッション、暗号化された資格情報、予定マップ用の D1
- React、Vite、[shadcn/ui](https://ui.shadcn.com) の Maia スタイル
- Worker 上の Hono

## GitHub Actions

`.github/workflows/deploy.yml` のワークフローは、リポジトリシークレット `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を追加し、`wrangler.toml` に実際の D1 `database_id` が入ったあと、`main` をデプロイします。
