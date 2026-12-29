import { decryptSecret, encryptSecret } from "./crypto";
import {
  findAccount,
  getAccount,
  requireEncryptionKey,
  updateAccount,
  upsertAccount,
  upsertCalendar,
  type AccountRow,
} from "./db";
import type { CalendarEvent, Env } from "./env";
import { googleTimeToIso } from "./ics";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CAL_API = "https://www.googleapis.com/calendar/v3";
const SCOPES = [
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
};

export function googleConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function googleAuthUrl(env: Env, redirectUri: string, state: string): string {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID ?? "");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent select_account");
  url.searchParams.set("state", state);
  return url.toString();
}

export function redirectUri(env: Env, request: Request): string {
  const base = (env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  return `${base}/api/auth/google/callback`;
}

async function exchangeToken(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error(`Google token exchange failed (${response.status})`);
  }
  return (await response.json()) as TokenResponse;
}

export async function finishGoogleOAuth(env: Env, sessionId: string, code: string, redirect: string): Promise<AccountRow> {
  const tokens = await exchangeToken(
    new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: redirect,
      grant_type: "authorization_code",
    }),
  );
  const key = requireEncryptionKey(env);
  const profile = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const email = profile.ok ? ((await profile.json()) as { email?: string }).email ?? null : null;
  const label = email ?? `google-${Date.now()}`;
  const existing = await findAccount(env.DB, sessionId, "google", label);
  const account = await upsertAccount(env.DB, sessionId, "google", label, {
    google_access_token_enc: await encryptSecret(tokens.access_token, key),
    google_refresh_token_enc: tokens.refresh_token
      ? await encryptSecret(tokens.refresh_token, key)
      : existing?.google_refresh_token_enc ?? null,
    google_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
  });
  const calendars = await listGoogleCalendars(env, account);
  let enabledOne = false;
  for (const calendar of calendars) {
    const enable = !enabledOne && calendar.primary;
    if (enable) enabledOne = true;
    await upsertCalendar(env.DB, sessionId, account.id, calendar.id, calendar.name, enable);
  }
  if (!enabledOne && calendars[0]) {
    await upsertCalendar(env.DB, sessionId, account.id, calendars[0].id, calendars[0].name, true);
  }
  return account;
}

export async function getGoogleAccessToken(env: Env, account: AccountRow): Promise<string> {
  if (!account.google_access_token_enc) throw new Error("Google Calendar is not connected");
  const key = requireEncryptionKey(env);
  const expires = account.google_token_expires_at ? new Date(account.google_token_expires_at).getTime() : 0;
  if (expires - Date.now() > 60_000) {
    return decryptSecret(account.google_access_token_enc, key);
  }
  if (!account.google_refresh_token_enc) {
    return decryptSecret(account.google_access_token_enc, key);
  }
  const refresh = await decryptSecret(account.google_refresh_token_enc, key);
  const tokens = await exchangeToken(
    new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
  );
  await updateAccount(env.DB, account.id, {
    google_access_token_enc: await encryptSecret(tokens.access_token, key),
    google_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
  });
  return tokens.access_token;
}

async function googleFetch(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${CAL_API}${path}`, { ...init, headers });
}

export async function listGoogleCalendars(env: Env, account: AccountRow) {
  const token = await getGoogleAccessToken(env, account);
  const response = await googleFetch(token, "/users/me/calendarList");
  if (!response.ok) throw new Error(`Could not list Google calendars (${response.status})`);
  const data = (await response.json()) as { items?: Array<{ id: string; summary: string; primary?: boolean }> };
  return (data.items ?? []).map((item) => ({
    id: item.id,
    name: item.summary,
    primary: Boolean(item.primary),
  }));
}

export async function refreshGoogleCalendars(env: Env, sessionId: string, accountId: string) {
  const account = await getAccount(env.DB, sessionId, accountId);
  if (!account || account.provider !== "google") throw new Error("Google account not found");
  const calendars = await listGoogleCalendars(env, account);
  for (const calendar of calendars) {
    await upsertCalendar(env.DB, sessionId, account.id, calendar.id, calendar.name, false);
  }
  return calendars;
}

type GoogleEvent = {
  id: string;
  iCalUID?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  recurrence?: string[];
  updated?: string;
  etag?: string;
};

function rruleFromGoogle(recurrence: string[] | undefined): string | null {
  const rule = recurrence?.find((line) => line.startsWith("RRULE:"));
  return rule ? rule.slice("RRULE:".length) : null;
}

export async function listGoogleEvents(
  env: Env,
  account: AccountRow,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<CalendarEvent[]> {
  const token = await getGoogleAccessToken(env, account);
  const events: CalendarEvent[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: "false",
      maxResults: "250",
      showDeleted: "false",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await googleFetch(token, `/calendars/${encodeURIComponent(calendarId)}/events?${params}`);
    if (!response.ok) throw new Error(`Could not list Google events (${response.status})`);
    const data = (await response.json()) as { items?: GoogleEvent[]; nextPageToken?: string };
    for (const item of data.items ?? []) {
      if (item.status === "cancelled") continue;
      const start = googleTimeToIso(item.start);
      const end = googleTimeToIso(item.end);
      events.push({
        uid: item.iCalUID || `${item.id}@google.intercal`,
        title: item.summary || "(untitled)",
        description: item.description || "",
        location: item.location || "",
        start: start.iso,
        end: end.iso,
        allDay: start.allDay,
        rrule: rruleFromGoogle(item.recurrence),
        updated: item.updated ?? null,
        etag: item.etag ?? null,
        googleEventId: item.id,
      });
    }
    pageToken = data.nextPageToken;
  } while (pageToken && events.length < 500);
  return events;
}

function toGoogleBody(event: CalendarEvent) {
  const start = event.allDay ? { date: event.start.slice(0, 10) } : { dateTime: new Date(event.start).toISOString() };
  const end = event.allDay ? { date: event.end.slice(0, 10) } : { dateTime: new Date(event.end).toISOString() };
  return {
    summary: event.title,
    description: event.description,
    location: event.location,
    start,
    end,
    iCalUID: event.uid,
    recurrence: event.rrule ? [`RRULE:${event.rrule}`] : undefined,
  };
}

export async function createGoogleEvent(env: Env, account: AccountRow, calendarId: string, event: CalendarEvent) {
  const token = await getGoogleAccessToken(env, account);
  const response = await googleFetch(token, `/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: "POST",
    body: JSON.stringify(toGoogleBody(event)),
  });
  if (!response.ok) throw new Error(`Could not create Google event (${response.status})`);
  return (await response.json()) as GoogleEvent;
}

export async function updateGoogleEvent(
  env: Env,
  account: AccountRow,
  calendarId: string,
  eventId: string,
  event: CalendarEvent,
) {
  const token = await getGoogleAccessToken(env, account);
  const response = await googleFetch(
    token,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: "PATCH", body: JSON.stringify(toGoogleBody(event)) },
  );
  if (!response.ok) throw new Error(`Could not update Google event (${response.status})`);
  return (await response.json()) as GoogleEvent;
}

export async function deleteGoogleEvent(env: Env, account: AccountRow, calendarId: string, eventId: string) {
  const token = await getGoogleAccessToken(env, account);
  const response = await googleFetch(
    token,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: "DELETE" },
  );
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error(`Could not delete Google event (${response.status})`);
  }
}
