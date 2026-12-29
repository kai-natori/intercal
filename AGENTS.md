# Intercal

Cloudflare Worker + Vite/React/shadcn app that syncs Google Calendar (OAuth) and Apple Calendar (iCloud CalDAV).

- UI: `src/`
- Worker API: `worker/`
- D1 schema: `migrations/`
- Deploy: `pnpm deploy` (see README)

Do not commit real client IDs, secrets, or Cloudflare account IDs. Use `.dev.vars` locally and Wrangler secrets in production.
