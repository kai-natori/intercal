# Intercal

[English](README.md) · [日本語](README.ja.md) · 简体中文

用于同步 **Google 日历** 和 **Apple 日历** 的应用，运行在 **Cloudflare Workers** 上。

任何人都可以部署自己的副本。本仓库不包含真实的 OAuth 客户端 ID、Cloudflare 账户 ID、Access 域名或密码。

## 功能

- 通过 OAuth 2.0 连接 Google 日历
- 通过 iCloud CalDAV 连接 Apple 日历（Apple 不为第三方网页应用提供公开的日历 OAuth）
- 允许一个人添加多个 Google 账户和多个 Apple 账户
- 显示每个账户的日历，并让用户选择要同步的日历
- 在所有已启用的日历之间双向同步
- 将 Google 令牌和 Apple App 专用密码加密后存入 D1
- 公开落地页在 `/`，同步仪表盘在 `/app`，方案页在 `/plans`
- 提供可见的 日本語 / English / 简体中文 语言切换。首次访问跟随浏览器语言。手动选择会保存在浏览器中。用户的日历数据不会被翻译

## 限制

- Apple 需要 [App 专用密码](https://appleid.apple.com)。普通 Apple ID 密码无效，Sign in with Apple 也不能授予日历权限。
- 令牌和 App 专用密码使用 `TOKEN_ENCRYPTION_KEY` 加密，并存储在**你自己的** D1 数据库中。请保护 Worker 密钥和 Cloudflare 账户。
- 同步覆盖标题、时间、地点、说明和简单的 `RRULE`，范围为过去 30 天到未来 180 天。出席者、提醒、附件和重复例外可能无法完整往返。
- 自托管部署通过 Cloudflare Access 登录。没有 Intercal 密码表单。
- 托管部署可以显示免费 / 付费方案。价格和结账 URL 是由所有者配置的占位符。
- 在托管部署中，每个浏览器都有自己的签名会话 Cookie。

## 一条命令部署

```bash
pnpm install
pnpm exec wrangler login
pnpm deploy
```

`pnpm deploy` 会：

1. 确认 Wrangler 已登录（或已设置 `CLOUDFLARE_API_TOKEN`）
2. 如果 `wrangler.toml` 仍是占位符 ID，则创建 D1 数据库 `intercal`
3. 构建 UI
4. 应用 D1 迁移
5. 部署 Worker

然后设置密钥（值由你自己提供，不要提交）：

```bash
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put TOKEN_ENCRYPTION_KEY   # openssl rand -hex 32
pnpm exec wrangler secret put SESSION_SECRET         # openssl rand -hex 32
```

把 `wrangler.toml` 中的 `APP_URL` 设为部署后的源，例如 `https://intercal.<your-subdomain>.workers.dev`，然后再次部署。在 Google Cloud 中添加这个已授权重定向 URI：

```text
${APP_URL}/api/auth/google/callback
```

并在该 OAuth 客户端上启用 Google Calendar API。

如果 API 令牌能看到多个 Cloudflare 账户，还要设置 `CLOUDFLARE_ACCOUNT_ID`。该值来自 Cloudflare 控制台；本仓库不会编造它。

## 本地开发

```bash
pnpm install
cp .dev.vars.example .dev.vars   # 填入你自己的值
pnpm exec wrangler d1 migrations apply intercal --local
pnpm build
pnpm exec wrangler dev
```

打开 `http://127.0.0.1:8787`。如果只改 UI，`pnpm dev` 会把 `/api` 代理到 8787 端口上的 Wrangler。

本地 Google OAuth 需要这个重定向 URI：

```text
http://127.0.0.1:8787/api/auth/google/callback
```

## 环境变量和 ID

| 名称 | 用途 | 是否为密钥 |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth | 配置值；如愿意仍不要放进 git |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 令牌交换 | 是 |
| `TOKEN_ENCRYPTION_KEY` | 加密 Google 令牌和 Apple App 专用密码 | 是 |
| `SESSION_SECRET` | 签署会话 Cookie | 是 |
| `APP_URL` | 公开源和 OAuth 重定向 | 否 |
| `CLOUDFLARE_API_TOKEN` | 从 CI 或本机部署 | 是 |
| `CLOUDFLARE_ACCOUNT_ID` | 需要时选择 Cloudflare 账户 | 标识符 |
| D1 `database_id` | 在 `wrangler d1 create intercal` 之后写入 `wrangler.toml`。已提交的值是占位符 `00000000-0000-0000-0000-000000000000` | 标识符 |
| Worker 名称 | `wrangler.toml` 中的 `intercal` | 名称，不是账户 ID |
| `DEPLOYMENT_MODE` | `selfhost` 或 `hosted` | 否 |
| `CF_ACCESS_TEAM_DOMAIN` | Access 团队域名，`your-team.cloudflareaccess.com` | 标识符 |
| `CF_ACCESS_AUD` | Access 应用 audience 标签 | 标识符 |
| `BILLING_CHECKOUT_URL` | 托管升级链接 | 否 |
| `PAID_PLAN_PRICE_LABEL` | 托管付费价格文本 | 否 |

不要编造 Access 域名、audience 标签、价格、结账 URL 或 Cloudflare 账户 ID。

## 自托管部署的 Cloudflare Access

1. 在 Cloudflare Zero Trust 中创建 **Self-hosted** Access 应用。
2. 把应用域名设为 Worker 主机名，例如 `intercal.<your-subdomain>.workers.dev` 或你的自定义域名。
3. 为可以打开这份副本的人添加 Allow 策略。
4. 复制团队域名和应用的 Audience (AUD) 标签。
5. 在 Worker 上设置 `CF_ACCESS_TEAM_DOMAIN` 和 `CF_ACCESS_AUD`。不要编造这些值。
6. 保持 `DEPLOYMENT_MODE=selfhost`。

之后 Access 会发送 `Cf-Access-Authenticated-User-Email` 和 `Cf-Access-Jwt-Assertion`。Intercal 使用该身份，不会再要求单独的密码。

## 部署时开关

`DEPLOYMENT_MODE` 决定这份副本如何运行：

- `selfhost`（默认）：公开的 `/` 是落地页。登录继续使用 Cloudflare Access。不需要托管方案计费。Access 团队域名和 audience 在部署者创建之前保持为空。
- `hosted`：公开的 `/` 是落地页。登录会打开免费 / 付费使用的浏览器会话。此模式不需要部署者的 Cloudflare Access 团队。

同步仪表盘在 `/app`。方案页在 `/plans`。

## 托管方案

设置 `DEPLOYMENT_MODE=hosted` 以显示免费和付费页面。免费方案最多 2 个账户和 4 本同步日历。付费方案最多 25 个账户和 50 本日历。自托管使用同样的 25 / 50 安全上限。有真实结账时再设置 `PAID_PLAN_PRICE_LABEL` 和 `BILLING_CHECKOUT_URL`。本仓库不包含价格、Stripe 密钥或计费 ID。托管模式不读取 Cloudflare Access 标头。

## 技术栈

- Cloudflare Workers + 静态资源（`wrangler.toml`）
- 用于会话、加密凭据和日程映射的 D1
- React、Vite，以及 [shadcn/ui](https://ui.shadcn.com) Maia 风格
- Worker 上的 Hono

## GitHub Actions

`.github/workflows/deploy.yml` 中的工作流会在你添加仓库密钥 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`，并且 `wrangler.toml` 包含真实 D1 `database_id` 之后，部署 `main`。
