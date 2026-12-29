import { Hono } from "hono";
import { accessConfigured, accessSessionId, isSelfHost, readAccessIdentity } from "./access";
import { connectApple, refreshAppleCalendars } from "./caldav";
import { randomId } from "./crypto";
import {
  addLog,
  countEnabledCalendars,
  createSession,
  deleteAccount,
  ensureSchema,
  getSyncState,
  listAccounts,
  listCalendars,
  listLogs,
  setCalendarEnabled,
  updateSyncState,
} from "./db";
import { PLAN_LIMITS, type Env } from "./env";
import { finishGoogleOAuth, googleAuthUrl, googleConfigured, redirectUri, refreshGoogleCalendars } from "./google";
import { cookieHeader, ensureSession, parseCookies, readSessionId } from "./session";
import { previewEvents, runSync } from "./sync";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", async (c, next) => {
  await ensureSchema(c.env.DB);
  await next();
});

function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

function missingSetup(env: Env): string[] {
  const missing: string[] = [];
  if (!env.SESSION_SECRET) missing.push("SESSION_SECRET");
  if (!env.TOKEN_ENCRYPTION_KEY) missing.push("TOKEN_ENCRYPTION_KEY");
  if (!env.GOOGLE_CLIENT_ID) missing.push("GOOGLE_CLIENT_ID");
  if (!env.GOOGLE_CLIENT_SECRET) missing.push("GOOGLE_CLIENT_SECRET");
  if (isSelfHost(env) && !accessConfigured(env)) {
    missing.push("CF_ACCESS_TEAM_DOMAIN");
    missing.push("CF_ACCESS_AUD");
  }
  return missing;
}

function limitsFor(env: Env, plan: "free" | "paid") {
  if (isSelfHost(env)) return PLAN_LIMITS.selfhost;
  return plan === "paid" ? PLAN_LIMITS.paid : PLAN_LIMITS.free;
}

async function resolveSession(request: Request, env: Env): Promise<{ sessionId: string; setCookie: string | null; email: string | null }> {
  if (isSelfHost(env)) {
    const identity = await readAccessIdentity(request, env);
    if (!identity) throw new Error("Cloudflare Access sign-in is required");
    const sessionId = accessSessionId(identity.email);
    await createSession(env.DB, sessionId, 3650);
    return { sessionId, setCookie: null, email: identity.email };
  }
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET is not set");
  const session = await ensureSession(request, env);
  return { ...session, email: null };
}

async function statusPayload(env: Env, sessionId: string | null, email: string | null) {
  const accounts = sessionId ? await listAccounts(env.DB, sessionId) : [];
  const calendars = sessionId ? await listCalendars(env.DB, sessionId) : [];
  const sync = sessionId ? await getSyncState(env.DB, sessionId) : null;
  const plan = sync?.plan === "paid" ? "paid" : "free";
  return {
    deploymentMode: isSelfHost(env) ? "selfhost" : "hosted",
    googleConfigured: googleConfigured(env),
    encryptionConfigured: Boolean(env.TOKEN_ENCRYPTION_KEY),
    sessionConfigured: Boolean(env.SESSION_SECRET),
    accessConfigured: accessConfigured(env),
    accessEmail: email,
    appUrl: env.APP_URL || "",
    plan,
    limits: limitsFor(env, plan),
    billingCheckoutUrl: env.BILLING_CHECKOUT_URL?.trim() || "",
    paidPlanPriceLabel: env.PAID_PLAN_PRICE_LABEL?.trim() || "",
    accounts: accounts.map((account) => ({
      id: account.id,
      provider: account.provider,
      label: account.label,
      calendars: calendars
        .filter((calendar) => calendar.account_id === account.id)
        .map((calendar) => ({
          id: calendar.id,
          name: calendar.name,
          enabled: calendar.enabled === 1,
        })),
    })),
    lastSyncAt: sync?.last_sync_at ?? null,
    lastSyncStatus: sync?.last_sync_status ?? null,
    lastSyncMessage: sync?.last_sync_message ?? null,
  };
}

app.get("/api/health", (c) => c.json({ ok: true, name: "intercal" }));

app.get("/api/status", async (c) => {
  const missing = missingSetup(c.env);
  try {
    const session = await resolveSession(c.req.raw, c.env);
    const logs = await listLogs(c.env.DB, session.sessionId);
    const response = c.json({ ...(await statusPayload(c.env, session.sessionId, session.email)), missing, logs, signedIn: true });
    if (session.setCookie) response.headers.append("Set-Cookie", session.setCookie);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sign-in required";
    return c.json({
      ...(await statusPayload(c.env, null, null)),
      missing,
      logs: [],
      signedIn: false,
      error: message,
    });
  }
});

app.get("/api/auth/google", async (c) => {
  if (!googleConfigured(c.env)) {
    return jsonError("Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.", 503);
  }
  try {
    const session = await resolveSession(c.req.raw, c.env);
    const accounts = await listAccounts(c.env.DB, session.sessionId);
    const sync = await getSyncState(c.env.DB, session.sessionId);
    const limits = limitsFor(c.env, sync?.plan === "paid" ? "paid" : "free");
    if (accounts.length >= limits.accounts) {
      return jsonError(`This plan allows ${limits.accounts} connected accounts.`, 403);
    }
    const state = randomId(16);
    const url = googleAuthUrl(c.env, redirectUri(c.env, c.req.raw), `${encodeURIComponent(session.sessionId)}.${state}`);
    const headers = new Headers({ Location: url });
    if (session.setCookie) headers.append("Set-Cookie", session.setCookie);
    headers.append("Set-Cookie", cookieHeader("intercal_oauth_state", state, c.req.raw, 600));
    return new Response(null, { status: 302, headers });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Sign-in required", 401);
  }
});

app.get("/api/auth/google/callback", async (c) => {
  const url = new URL(c.req.url);
  const origin = (c.env.APP_URL || url.origin).replace(/\/$/, "");
  if (url.searchParams.get("error")) return c.redirect(`${origin}/app?google=denied`);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const cookies = parseCookies(c.req.header("Cookie") ?? null);
  const splitAt = state.lastIndexOf(".");
  const sessionFromState = splitAt === -1 ? "" : decodeURIComponent(state.slice(0, splitAt));
  const stateToken = splitAt === -1 ? "" : state.slice(splitAt + 1);
  if (!code || !stateToken || cookies.intercal_oauth_state !== stateToken) {
    return c.redirect(`${origin}/app?google=invalid`);
  }
  let sessionId = sessionFromState;
  if (!isSelfHost(c.env)) {
    sessionId = (await readSessionId(c.req.raw, c.env)) ?? sessionFromState;
  }
  if (!sessionId) return c.redirect(`${origin}/app?google=session`);
  try {
    await finishGoogleOAuth(c.env, sessionId, code, redirectUri(c.env, c.req.raw));
    await addLog(c.env.DB, sessionId, "info", "Connected a Google account");
    return c.redirect(`${origin}/app?google=connected`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "oauth_failed";
    await addLog(c.env.DB, sessionId, "error", message);
    return c.redirect(`${origin}/app?google=error`);
  }
});

app.post("/api/auth/apple", async (c) => {
  if (!c.env.TOKEN_ENCRYPTION_KEY) {
    return jsonError("Set TOKEN_ENCRYPTION_KEY before connecting Apple Calendar.", 503);
  }
  const body = await c.req.json<{ appleId?: string; password?: string }>();
  const appleId = body.appleId?.trim() ?? "";
  const password = body.password?.trim() ?? "";
  if (!appleId || !password) return jsonError("Apple ID and app-specific password are required");
  try {
    const session = await resolveSession(c.req.raw, c.env);
    const accounts = await listAccounts(c.env.DB, session.sessionId);
    const sync = await getSyncState(c.env.DB, session.sessionId);
    const limits = limitsFor(c.env, sync?.plan === "paid" ? "paid" : "free");
    const already = accounts.some((account) => account.provider === "apple" && account.label === appleId);
    if (!already && accounts.length >= limits.accounts) {
      return jsonError(`This plan allows ${limits.accounts} connected accounts.`, 403);
    }
    const result = await connectApple(c.env, session.sessionId, appleId, password);
    await addLog(c.env.DB, session.sessionId, "info", `Connected Apple account ${appleId}`);
    const response = c.json({ ok: true, accountId: result.account.id, calendars: result.calendars });
    if (session.setCookie) response.headers.append("Set-Cookie", session.setCookie);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not connect to iCloud";
    const status = message.includes("Access") ? 401 : 401;
    return jsonError(message, status);
  }
});

app.post("/api/accounts/:id/disconnect", async (c) => {
  try {
    const session = await resolveSession(c.req.raw, c.env);
    await deleteAccount(c.env.DB, session.sessionId, c.req.param("id"));
    return c.json({ ok: true });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Sign-in required", 401);
  }
});

app.post("/api/accounts/:id/refresh", async (c) => {
  try {
    const session = await resolveSession(c.req.raw, c.env);
    const accounts = await listAccounts(c.env.DB, session.sessionId);
    const account = accounts.find((item) => item.id === c.req.param("id"));
    if (!account) return jsonError("Account not found", 404);
    if (account.provider === "google") await refreshGoogleCalendars(c.env, session.sessionId, account.id);
    else await refreshAppleCalendars(c.env, session.sessionId, account.id);
    return c.json({ ok: true });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not refresh calendars", 400);
  }
});

app.post("/api/calendars/:id", async (c) => {
  try {
    const session = await resolveSession(c.req.raw, c.env);
    const body = await c.req.json<{ enabled?: boolean }>();
    const enabled = Boolean(body.enabled);
    if (enabled) {
      const sync = await getSyncState(c.env.DB, session.sessionId);
      const limits = limitsFor(c.env, sync?.plan === "paid" ? "paid" : "free");
      const count = await countEnabledCalendars(c.env.DB, session.sessionId);
      const calendars = await listCalendars(c.env.DB, session.sessionId);
      const current = calendars.find((calendar) => calendar.id === c.req.param("id"));
      if (current?.enabled !== 1 && count >= limits.calendars) {
        return jsonError(`This plan allows ${limits.calendars} calendars in sync.`, 403);
      }
    }
    await setCalendarEnabled(c.env.DB, session.sessionId, c.req.param("id"), enabled);
    return c.json({ ok: true });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Sign-in required", 401);
  }
});

app.post("/api/sync", async (c) => {
  try {
    const session = await resolveSession(c.req.raw, c.env);
    const result = await runSync(c.env, session.sessionId);
    return c.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    try {
      const session = await resolveSession(c.req.raw, c.env);
      await updateSyncState(c.env.DB, session.sessionId, {
        last_sync_at: new Date().toISOString(),
        last_sync_status: "error",
        last_sync_message: message,
      });
      await addLog(c.env.DB, session.sessionId, "error", message);
    } catch {
      // Status write needs a session; the original error is enough.
    }
    return jsonError(message, 400);
  }
});

app.get("/api/events", async (c) => {
  try {
    const session = await resolveSession(c.req.raw, c.env);
    return c.json(await previewEvents(c.env, session.sessionId));
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not load events", 400);
  }
});

app.notFound((c) => {
  if (new URL(c.req.url).pathname.startsWith("/api/")) {
    return jsonError("Not found", 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
