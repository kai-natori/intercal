# Intercal

Self-hosted calendar sync for **Google Calendar** and **Apple Calendar**, built to run on **Cloudflare Workers**.

Anyone can deploy their own copy. This repository does not include real OAuth client IDs, Cloudflare account IDs, or passwords.

## What it does

- Connects Google Calendar with OAuth 2.0
- Connects Apple Calendar over iCloud CalDAV (Apple has no public calendar OAuth for third-party web apps)
- Lets you pick one calendar on each side
- Syncs both ways: create, update, and delete mapped events
- Stores Google tokens and the Apple app-specific password encrypted in D1

## Limits

- Apple requires an [app-specific password](https://appleid.apple.com). Your normal Apple ID password will not work, and Sign in with Apple cannot grant calendar access.
- Tokens and the app-specific password are encrypted with `TOKEN_ENCRYPTION_KEY` and stored in **your** D1 database. Protect the Worker secrets and the Cloudflare account.
- Sync copies title, time, location, description, and a simple `RRULE` in a window of 30 days back and 180 days ahead. Attendees, reminders, attachments, and recurrence exceptions may not round-trip.
- Each browser gets its own signed session cookie. There is no separate Intercal login.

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

## Environment variables

| Name | Where it is used | Secret? |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth | Treat as config; still keep it out of git if you prefer |
| `GOOGLE_CLIENT_SECRET` | Google OAuth token exchange | Yes |
| `TOKEN_ENCRYPTION_KEY` | Encrypts Google tokens and the Apple app-specific password | Yes |
| `SESSION_SECRET` | Signs the session cookie | Yes |
| `APP_URL` | Public origin and OAuth redirect | No |
| `CLOUDFLARE_API_TOKEN` | Deploy from CI or a machine | Yes |
| `CLOUDFLARE_ACCOUNT_ID` | Selects the Cloudflare account when needed | Identifier |
| D1 `database_id` | Bound in `wrangler.toml` after `wrangler d1 create intercal` | Identifier |

## Stack

- Cloudflare Workers + static assets (`wrangler.toml`)
- D1 for sessions, encrypted credentials, and event maps
- React, Vite, and [shadcn/ui](https://ui.shadcn.com)
- Hono on the Worker

## GitHub Actions

The workflow in `.github/workflows/deploy.yml` deploys `main` when you add repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and after `wrangler.toml` contains your real D1 `database_id`.
