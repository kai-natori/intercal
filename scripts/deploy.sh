#!/usr/bin/env bash
# One-command deploy for your own Cloudflare account.
# Requires: Node 22+, pnpm, and either `wrangler login` or CLOUDFLARE_API_TOKEN.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PLACEHOLDER_DB_ID="00000000-0000-0000-0000-000000000000"

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

need pnpm
need npx

echo "Checking Cloudflare auth..."
if ! pnpm exec wrangler whoami >/dev/null 2>&1; then
  echo "Wrangler is not authenticated."
  echo "Run: pnpm exec wrangler login"
  echo "Or export CLOUDFLARE_API_TOKEN with Workers and D1 edit rights."
  echo "Optional: export CLOUDFLARE_ACCOUNT_ID if the token can see more than one account."
  exit 1
fi

current_id="$(awk -F'"' '/^database_id/ { print $2; exit }' wrangler.toml || true)"
if [[ -z "${current_id}" || "${current_id}" == "${PLACEHOLDER_DB_ID}" ]]; then
  echo "Creating D1 database intercal (or reusing it if it already exists)..."
  create_out="$(pnpm exec wrangler d1 create intercal 2>&1 || true)"
  echo "${create_out}"
  db_id="$(printf '%s\n' "${create_out}" | sed -n 's/.*database_id = "\([^"]*\)".*/\1/p' | head -n1)"
  if [[ -z "${db_id}" ]]; then
    db_id="$(pnpm exec wrangler d1 list --json | node -e '
      const rows = JSON.parse(require("fs").readFileSync(0, "utf8"));
      const match = rows.find((row) => row.name === "intercal");
      if (!match) process.exit(1);
      process.stdout.write(match.uuid || match.database_id || "");
    ')"
  fi
  if [[ -z "${db_id}" ]]; then
    echo "Could not determine the D1 database_id. Create it with: pnpm exec wrangler d1 create intercal" >&2
    exit 1
  fi
  node -e '
    const fs = require("fs");
    const path = "wrangler.toml";
    const id = process.argv[1];
    const text = fs.readFileSync(path, "utf8").replace(
      /database_id = "[^"]+"/,
      `database_id = "${id}"`,
    );
    fs.writeFileSync(path, text);
  ' "${db_id}"
  echo "Wrote D1 database_id into wrangler.toml. Commit that ID if you want later deploys to reuse it."
fi

echo "Building frontend..."
pnpm build

echo "Applying D1 migrations..."
pnpm exec wrangler d1 migrations apply intercal --remote

missing=0
for secret in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET TOKEN_ENCRYPTION_KEY SESSION_SECRET; do
  if ! pnpm exec wrangler secret list 2>/dev/null | grep -q "${secret}"; then
    echo "Secret ${secret} is not set on the Worker yet."
    missing=1
  fi
done

if [[ "${missing}" -eq 1 ]]; then
  echo
  echo "Set the missing secrets, then re-run pnpm deploy:"
  echo "  pnpm exec wrangler secret put GOOGLE_CLIENT_ID"
  echo "  pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET"
  echo "  pnpm exec wrangler secret put TOKEN_ENCRYPTION_KEY"
  echo "  pnpm exec wrangler secret put SESSION_SECRET"
  echo "TOKEN_ENCRYPTION_KEY and SESSION_SECRET can be: openssl rand -hex 32"
  echo
fi

echo "Deploying Worker..."
pnpm exec wrangler deploy

echo
echo "After deploy, set APP_URL to the workers.dev (or custom) origin:"
echo "  edit wrangler.toml [vars] APP_URL, or pass it as a dashboard variable"
echo "Then add this Google OAuth redirect URI:"
echo "  \${APP_URL}/api/auth/google/callback"
