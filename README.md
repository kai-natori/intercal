# Intercal

English · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

Calendar sync for **Google Calendar** and **Apple Calendar**, built to run on **Cloudflare Workers**.

Anyone can deploy their own copy. This repository does not include real OAuth client IDs, Cloudflare account IDs, Access domains, or passwords.

## What it does

- Connects Google Calendar with OAuth 2.0
- Connects Apple Calendar over iCloud CalDAV (Apple has no public calendar OAuth for third-party web apps)
- Lets one person add several Google accounts and several Apple accounts
- Lets each account expose its calendars, and lets the user choose which calendars sync
- Syncs both ways across every enabled calendar
- Stores Google tokens and Apple app-specific passwords encrypted in D1
- Serves a public landing page at `/`, the sync dashboard at `/app`, and plans at `/plans`
- Offers a visible language switcher for 日本語 / English / 简体中文. The first visit follows the browser language. A manual choice is stored in the browser. User calendar data is not translated.

## Limits

- Apple requires an [app-specific password](https://appleid.apple.com). Your normal Apple ID password will not work, and Sign in with Apple cannot grant calendar access.
- Tokens and the app-specific password are encrypted with `TOKEN_ENCRYPTION_KEY` and stored in **your** D1 database. Protect the Worker secrets and the Cloudflare account.
- Sync copies title, time, location, description, and a simple `RRULE` in a window of 30 days back and 180 days ahead. Attendees, reminders, attachments, and recurrence exceptions may not round-trip.
- A self-hosted deploy signs in with Cloudflare Access. There is no Intercal password form.
- A hosted deploy can show Free and Paid plans. Prices and checkout URLs are owner-configured placeholders.
- On a hosted deploy, each browser gets its own signed session cookie.

## One-command deploy

```bash
pnpm install
pnpm exec wrangler login
pnpm deploy
```

`pnpm deploy` will:

1. Confirm Wrangler is logged in (or that `CLOUDFLARE_API_TOKEN` is set)
2. Create the D1 database `intercal` if `wrangler.toml` still has the placeholder ID
3. Build the UI
4. Apply D1 migrations
5. Deploy the Worker

Then set secrets (values are yours; do not commit them):

```bash
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put TOKEN_ENCRYPTION_KEY   # openssl rand -hex 32
pnpm exec wrangler secret put SESSION_SECRET         # openssl rand -hex 32
```

Set `APP_URL` in `wrangler.toml` to the deployed origin, for example `https://intercal.<your-subdomain>.workers.dev`, and deploy again. In Google Cloud, add this authorized redirect URI:

```text
${APP_URL}/api/auth/google/callback
```

Enable the Google Calendar API on that OAuth client.

If your API token can see more than one Cloudflare account, also set `CLOUDFLARE_ACCOUNT_ID`. That value comes from the Cloudflare dashboard; this repo does not invent one.

## Local development

```bash
pnpm install
cp .dev.vars.example .dev.vars   # fill in your own values
pnpm exec wrangler d1 migrations apply intercal --local
pnpm build
pnpm exec wrangler dev
```

Open `http://127.0.0.1:8787`. For UI-only work, `pnpm dev` proxies `/api` to Wrangler on port 8787.

Google OAuth locally needs this redirect URI:

```text
http://127.0.0.1:8787/api/auth/google/callback
```

## Environment variables and IDs

| Name | Where it is used | Secret? |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth | Treat as config; still keep it out of git if you prefer |
| `GOOGLE_CLIENT_SECRET` | Google OAuth token exchange | Yes |
| `TOKEN_ENCRYPTION_KEY` | Encrypts Google tokens and the Apple app-specific password | Yes |
| `SESSION_SECRET` | Signs the session cookie | Yes |
| `APP_URL` | Public origin and OAuth redirect | No |
| `CLOUDFLARE_API_TOKEN` | Deploy from CI or a machine | Yes |
| `CLOUDFLARE_ACCOUNT_ID` | Selects the Cloudflare account when needed | Identifier |
| D1 `database_id` | Bound in `wrangler.toml` after `wrangler d1 create intercal`. The committed value is the placeholder `00000000-0000-0000-0000-000000000000`. | Identifier |
| Worker name | `intercal` in `wrangler.toml` | Name, not an account ID |
| `DEPLOYMENT_MODE` | `selfhost` or `hosted` | No |
| `CF_ACCESS_TEAM_DOMAIN` | Access team domain, `your-team.cloudflareaccess.com` | Identifier |
| `CF_ACCESS_AUD` | Access application audience tag | Identifier |
| `BILLING_CHECKOUT_URL` | Hosted upgrade link | No |
| `PAID_PLAN_PRICE_LABEL` | Hosted paid price text | No |

Do not invent Access domains, audience tags, prices, checkout URLs, or Cloudflare account IDs.

## Cloudflare Access for a self-hosted deploy

1. In Cloudflare Zero Trust, create a **Self-hosted** Access application.
2. Set the application domain to the Worker hostname, such as `intercal.<your-subdomain>.workers.dev` or your custom domain.
3. Add an Allow policy for the people who may open this copy.
4. Copy the team domain and the application Audience (AUD) tag.
5. Set `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` on the Worker. Do not invent these values.
6. Leave `DEPLOYMENT_MODE=selfhost`.

Access then sends `Cf-Access-Authenticated-User-Email` and `Cf-Access-Jwt-Assertion`. Intercal uses that identity. It does not ask for a separate password.

## Deploy-time switch

`DEPLOYMENT_MODE` chooses how this copy runs:

- `selfhost` (default): the public `/` page is a landing page. Login continues with Cloudflare Access. Hosted plan billing is not required. Access team domain and audience stay empty until the deployer creates them.
- `hosted`: the public `/` page is a landing page. Login opens a browser session for Free and Paid use. This mode does not require the deployer’s Cloudflare Access team.

The sync dashboard lives at `/app`. Plans live at `/plans`.

## Hosted plans

Set `DEPLOYMENT_MODE=hosted` to show the Free and Paid screens. Free allows 2 accounts and 4 calendars in sync. Paid allows 25 accounts and 50 calendars. Self-host uses the same 25 / 50 safety ceiling. Set `PAID_PLAN_PRICE_LABEL` and `BILLING_CHECKOUT_URL` when you have a real checkout. This repository does not include a price, Stripe key, or billing ID. Hosted mode does not read Cloudflare Access headers.

## Stack

- Cloudflare Workers + static assets (`wrangler.toml`)
- D1 for sessions, encrypted credentials, and event maps
- React, Vite, and [shadcn/ui](https://ui.shadcn.com) Maia style
- Hono on the Worker

## GitHub Actions

The workflow in `.github/workflows/deploy.yml` deploys `main` when you add repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and after `wrangler.toml` contains your real D1 `database_id`.
