import { Hono } from "hono";
import { connectApple, listAppleCalendars } from "./caldav";
import { addLog, ensureSchema, getConnection, listLogs, updateConnection } from "./db";
import type { Env, PublicStatus } from "./env";
import { finishGoogleOAuth, googleAuthUrl, googleConfigured, listGoogleCalendars, redirectUri } from "./google";
import { randomId } from "./crypto";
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
  return missing;
}

async function statusPayload(env: Env, sessionId: string | null): Promise<PublicStatus> {
  const row = sessionId ? await getConnection(env.DB, sessionId) : null;
  return {
    googleConfigured: googleConfigured(env),
    encryptionConfigured: Boolean(env.TOKEN_ENCRYPTION_KEY),
    sessionConfigured: Boolean(env.SESSION_SECRET),
    appUrl: env.APP_URL || "",
    google: {
      connected: Boolean(row?.google_refresh_token_enc || row?.google_access_token_enc),
      email: row?.google_email ?? null,
      calendarId: row?.google_calendar_id ?? null,
    },
    apple: {
      connected: Boolean(row?.apple_password_enc),
      appleId: row?.apple_id ?? null,
      calendarUrl: row?.apple_calendar_url ?? null,
      calendarName: row?.apple_calendar_name ?? null,
    },
    lastSyncAt: row?.last_sync_at ?? null,
    lastSyncStatus: row?.last_sync_status ?? null,
    lastSyncMessage: row?.last_sync_message ?? null,
  };
}

app.get("/api/health", (c) => c.json({ ok: true, name: "intercal" }));

app.get("/api/status", async (c) => {
  const missing = missingSetup(c.env);
  if (!c.env.SESSION_SECRET) {
    return c.json({ ...(await statusPayload(c.env, null)), missing, logs: [] });
  }
  const { sessionId, setCookie } = await ensureSession(c.req.raw, c.env);
  const logs = await listLogs(c.env.DB, sessionId);
  const response = c.json({ ...(await statusPayload(c.env, sessionId)), missing, logs });
  if (setCookie) response.headers.append("Set-Cookie", setCookie);
  return response;
});

app.get("/api/auth/google", async (c) => {
  if (!googleConfigured(c.env) || !c.env.SESSION_SECRET) {
    return jsonError("Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.", 503);
  }
  const { sessionId, setCookie } = await ensureSession(c.req.raw, c.env);
  const state = randomId(16);
  const url = googleAuthUrl(c.env, redirectUri(c.env, c.req.raw), `${sessionId}.${state}`);
  const headers = new Headers({ Location: url });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  headers.append("Set-Cookie", cookieHeader("intercal_oauth_state", state, c.req.raw, 600));
  return new Response(null, { status: 302, headers });
});

app.get("/api/auth/google/callback", async (c) => {
  const url = new URL(c.req.url);
  const err = url.searchParams.get("error");
  const origin = (c.env.APP_URL || url.origin).replace(/\/$/, "");
  if (err) return c.redirect(`${origin}/?google=denied`);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const cookies = parseCookies(c.req.header("Cookie") ?? null);
  const [sessionFromState, stateToken] = state.split(".");
  if (!code || !stateToken || cookies.intercal_oauth_state !== stateToken) {
    return c.redirect(`${origin}/?google=invalid`);
  }
  const sessionId = (await readSessionId(c.req.raw, c.env)) ?? sessionFromState;
  if (!sessionId) return c.redirect(`${origin}/?google=session`);
  try {
    await finishGoogleOAuth(c.env, sessionId, code, redirectUri(c.env, c.req.raw));
    await addLog(c.env.DB, sessionId, "info", "Connected Google Calendar");
    return c.redirect(`${origin}/?google=connected`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "oauth_failed";
    await addLog(c.env.DB, sessionId, "error", message);
    return c.redirect(`${origin}/?google=error`);
  }
});

app.post("/api/auth/google/disconnect", async (c) => {
  const sessionId = await readSessionId(c.req.raw, c.env);
  if (!sessionId) return jsonError("No session", 401);
  await updateConnection(c.env.DB, sessionId, {
    google_email: null,
    google_refresh_token_enc: null,
    google_access_token_enc: null,
    google_token_expires_at: null,
    google_calendar_id: null,
  });
  return c.json({ ok: true });
});

app.post("/api/auth/apple", async (c) => {
  if (!c.env.TOKEN_ENCRYPTION_KEY || !c.env.SESSION_SECRET) {
    return jsonError("Set TOKEN_ENCRYPTION_KEY and SESSION_SECRET before connecting Apple Calendar.", 503);
  }
  const body = await c.req.json<{ appleId?: string; password?: string }>();
  const appleId = body.appleId?.trim() ?? "";
  const password = body.password?.trim() ?? "";
  if (!appleId || !password) return jsonError("Apple ID and app-specific password are required");
  const { sessionId, setCookie } = await ensureSession(c.req.raw, c.env);
  try {
    const calendars = await connectApple(c.env, sessionId, appleId, password);
    await addLog(c.env.DB, sessionId, "info", "Connected Apple Calendar over CalDAV");
    const response = c.json({ ok: true, calendars });
    if (setCookie) response.headers.append("Set-Cookie", setCookie);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not connect to iCloud";
    return jsonError(message, 401);
  }
});

app.post("/api/auth/apple/disconnect", async (c) => {
  const sessionId = await readSessionId(c.req.raw, c.env);
  if (!sessionId) return jsonError("No session", 401);
  await updateConnection(c.env.DB, sessionId, {
    apple_id: null,
    apple_password_enc: null,
    apple_principal_url: null,
    apple_home_url: null,
    apple_calendar_url: null,
    apple_calendar_name: null,
  });
  return c.json({ ok: true });
});

app.get("/api/calendars", async (c) => {
  const sessionId = await readSessionId(c.req.raw, c.env);
  if (!sessionId) return jsonError("No session", 401);
  const google = (await getConnection(c.env.DB, sessionId))?.google_access_token_enc
    ? await listGoogleCalendars(c.env, sessionId)
    : [];
  const apple = (await getConnection(c.env.DB, sessionId))?.apple_password_enc
    ? await listAppleCalendars(c.env, sessionId)
    : [];
  return c.json({ google, apple });
});

app.post("/api/calendars", async (c) => {
  const sessionId = await readSessionId(c.req.raw, c.env);
  if (!sessionId) return jsonError("No session", 401);
  const body = await c.req.json<{ googleCalendarId?: string; appleCalendarUrl?: string; appleCalendarName?: string }>();
  const patch: { google_calendar_id?: string; apple_calendar_url?: string; apple_calendar_name?: string } = {};
  if (body.googleCalendarId) patch.google_calendar_id = body.googleCalendarId;
  if (body.appleCalendarUrl) patch.apple_calendar_url = body.appleCalendarUrl;
  if (body.appleCalendarName) patch.apple_calendar_name = body.appleCalendarName;
  await updateConnection(c.env.DB, sessionId, patch);
  return c.json({ ok: true });
});

app.post("/api/sync", async (c) => {
  const sessionId = await readSessionId(c.req.raw, c.env);
  if (!sessionId) return jsonError("No session", 401);
  try {
    const result = await runSync(c.env, sessionId);
    return c.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    await updateConnection(c.env.DB, sessionId, {
      last_sync_at: new Date().toISOString(),
      last_sync_status: "error",
      last_sync_message: message,
    });
    await addLog(c.env.DB, sessionId, "error", message);
    return jsonError(message, 400);
  }
});

app.get("/api/events", async (c) => {
  const sessionId = await readSessionId(c.req.raw, c.env);
  if (!sessionId) return jsonError("No session", 401);
  try {
    return c.json(await previewEvents(c.env, sessionId));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load events";
    return jsonError(message, 400);
  }
});

app.notFound((c) => {
  if (new URL(c.req.url).pathname.startsWith("/api/")) {
    return jsonError("Not found", 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
