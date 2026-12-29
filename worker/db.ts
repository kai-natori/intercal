import { randomId } from "./crypto";
import type { Env, PlanId } from "./env";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  google_refresh_token_enc TEXT,
  google_access_token_enc TEXT,
  google_token_expires_at TEXT,
  apple_password_enc TEXT,
  apple_principal_url TEXT,
  apple_home_url TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, provider, label)
);
CREATE TABLE IF NOT EXISTS calendars (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  remote_id TEXT NOT NULL,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  UNIQUE(account_id, remote_id)
);
CREATE TABLE IF NOT EXISTS sync_state (
  session_id TEXT PRIMARY KEY,
  plan TEXT NOT NULL DEFAULT 'free',
  last_sync_at TEXT,
  last_sync_status TEXT,
  last_sync_message TEXT
);
CREATE TABLE IF NOT EXISTS calendar_event_maps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  calendar_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  remote_event_id TEXT,
  etag TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(calendar_id, uid)
);
CREATE TABLE IF NOT EXISTS sync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  level TEXT NOT NULL,
  message TEXT NOT NULL
);
`;

export type AccountRow = {
  id: string;
  session_id: string;
  provider: "google" | "apple";
  label: string;
  google_refresh_token_enc: string | null;
  google_access_token_enc: string | null;
  google_token_expires_at: string | null;
  apple_password_enc: string | null;
  apple_principal_url: string | null;
  apple_home_url: string | null;
  created_at: string;
};

export type CalendarRow = {
  id: string;
  account_id: string;
  session_id: string;
  remote_id: string;
  name: string;
  enabled: number;
};

export type SyncStateRow = {
  session_id: string;
  plan: PlanId;
  last_sync_at: string | null;
  last_sync_status: string | null;
  last_sync_message: string | null;
};

export async function ensureSchema(db: D1Database): Promise<void> {
  for (const statement of SCHEMA.split(";").map((part) => part.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
}

export async function createSession(db: D1Database, id: string, days = 30): Promise<void> {
  const now = new Date();
  const expires = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  await db
    .prepare("INSERT OR IGNORE INTO sessions (id, created_at, expires_at) VALUES (?, ?, ?)")
    .bind(id, now.toISOString(), expires.toISOString())
    .run();
  await db.prepare("INSERT OR IGNORE INTO sync_state (session_id, plan) VALUES (?, 'free')").bind(id).run();
}

export async function sessionValid(db: D1Database, id: string): Promise<boolean> {
  const row = await db.prepare("SELECT expires_at FROM sessions WHERE id = ?").bind(id).first<{ expires_at: string }>();
  if (!row) return false;
  return new Date(row.expires_at).getTime() > Date.now();
}

export async function getSyncState(db: D1Database, sessionId: string): Promise<SyncStateRow | null> {
  return db.prepare("SELECT * FROM sync_state WHERE session_id = ?").bind(sessionId).first<SyncStateRow>();
}

export async function updateSyncState(
  db: D1Database,
  sessionId: string,
  patch: Partial<Omit<SyncStateRow, "session_id">>,
): Promise<void> {
  const entries = Object.entries(patch);
  if (entries.length === 0) return;
  await createSession(db, sessionId);
  const sets = entries.map(([key]) => `${key} = ?`).join(", ");
  await db
    .prepare(`UPDATE sync_state SET ${sets} WHERE session_id = ?`)
    .bind(...entries.map(([, value]) => value), sessionId)
    .run();
}

export async function listAccounts(db: D1Database, sessionId: string): Promise<AccountRow[]> {
  const result = await db
    .prepare("SELECT * FROM accounts WHERE session_id = ? ORDER BY created_at ASC")
    .bind(sessionId)
    .all<AccountRow>();
  return result.results ?? [];
}

export async function getAccount(db: D1Database, sessionId: string, accountId: string): Promise<AccountRow | null> {
  return db
    .prepare("SELECT * FROM accounts WHERE session_id = ? AND id = ?")
    .bind(sessionId, accountId)
    .first<AccountRow>();
}

export async function findAccount(
  db: D1Database,
  sessionId: string,
  provider: "google" | "apple",
  label: string,
): Promise<AccountRow | null> {
  return db
    .prepare("SELECT * FROM accounts WHERE session_id = ? AND provider = ? AND label = ?")
    .bind(sessionId, provider, label)
    .first<AccountRow>();
}

export async function upsertAccount(
  db: D1Database,
  sessionId: string,
  provider: "google" | "apple",
  label: string,
  fields: Partial<Omit<AccountRow, "id" | "session_id" | "provider" | "label" | "created_at">>,
): Promise<AccountRow> {
  const existing = await findAccount(db, sessionId, provider, label);
  if (existing) {
    const entries = Object.entries(fields);
    if (entries.length > 0) {
      const sets = entries.map(([key]) => `${key} = ?`).join(", ");
      await db
        .prepare(`UPDATE accounts SET ${sets} WHERE id = ?`)
        .bind(...entries.map(([, value]) => value), existing.id)
        .run();
    }
    return (await getAccount(db, sessionId, existing.id))!;
  }
  const id = randomId(12);
  await db
    .prepare(
      `INSERT INTO accounts (
        id, session_id, provider, label, google_refresh_token_enc, google_access_token_enc,
        google_token_expires_at, apple_password_enc, apple_principal_url, apple_home_url, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      sessionId,
      provider,
      label,
      fields.google_refresh_token_enc ?? null,
      fields.google_access_token_enc ?? null,
      fields.google_token_expires_at ?? null,
      fields.apple_password_enc ?? null,
      fields.apple_principal_url ?? null,
      fields.apple_home_url ?? null,
      new Date().toISOString(),
    )
    .run();
  return (await getAccount(db, sessionId, id))!;
}

export async function updateAccount(
  db: D1Database,
  accountId: string,
  patch: Partial<Omit<AccountRow, "id" | "session_id" | "provider" | "label" | "created_at">>,
): Promise<void> {
  const entries = Object.entries(patch);
  if (entries.length === 0) return;
  const sets = entries.map(([key]) => `${key} = ?`).join(", ");
  await db
    .prepare(`UPDATE accounts SET ${sets} WHERE id = ?`)
    .bind(...entries.map(([, value]) => value), accountId)
    .run();
}

export async function deleteAccount(db: D1Database, sessionId: string, accountId: string): Promise<void> {
  const calendars = await listCalendars(db, sessionId);
  for (const calendar of calendars.filter((item) => item.account_id === accountId)) {
    await db.prepare("DELETE FROM calendar_event_maps WHERE calendar_id = ?").bind(calendar.id).run();
  }
  await db.prepare("DELETE FROM calendars WHERE session_id = ? AND account_id = ?").bind(sessionId, accountId).run();
  await db.prepare("DELETE FROM accounts WHERE session_id = ? AND id = ?").bind(sessionId, accountId).run();
}

export async function listCalendars(db: D1Database, sessionId: string): Promise<CalendarRow[]> {
  const result = await db
    .prepare("SELECT * FROM calendars WHERE session_id = ? ORDER BY name ASC")
    .bind(sessionId)
    .all<CalendarRow>();
  return result.results ?? [];
}

export async function upsertCalendar(
  db: D1Database,
  sessionId: string,
  accountId: string,
  remoteId: string,
  name: string,
  enableIfNew: boolean,
): Promise<void> {
  const existing = await db
    .prepare("SELECT id FROM calendars WHERE account_id = ? AND remote_id = ?")
    .bind(accountId, remoteId)
    .first<{ id: string }>();
  if (existing) {
    await db.prepare("UPDATE calendars SET name = ? WHERE id = ?").bind(name, existing.id).run();
    return;
  }
  await db
    .prepare("INSERT INTO calendars (id, account_id, session_id, remote_id, name, enabled) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(randomId(12), accountId, sessionId, remoteId, name, enableIfNew ? 1 : 0)
    .run();
}

export async function setCalendarEnabled(
  db: D1Database,
  sessionId: string,
  calendarId: string,
  enabled: boolean,
): Promise<void> {
  await db
    .prepare("UPDATE calendars SET enabled = ? WHERE session_id = ? AND id = ?")
    .bind(enabled ? 1 : 0, sessionId, calendarId)
    .run();
}

export async function countEnabledCalendars(db: D1Database, sessionId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS count FROM calendars WHERE session_id = ? AND enabled = 1")
    .bind(sessionId)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

export async function addLog(db: D1Database, sessionId: string, level: string, message: string): Promise<void> {
  await db
    .prepare("INSERT INTO sync_logs (session_id, created_at, level, message) VALUES (?, ?, ?, ?)")
    .bind(sessionId, new Date().toISOString(), level, message)
    .run();
}

export async function listLogs(db: D1Database, sessionId: string, limit = 30) {
  const result = await db
    .prepare("SELECT created_at, level, message FROM sync_logs WHERE session_id = ? ORDER BY id DESC LIMIT ?")
    .bind(sessionId, limit)
    .all<{ created_at: string; level: string; message: string }>();
  return result.results ?? [];
}

export async function upsertMap(
  db: D1Database,
  sessionId: string,
  calendarId: string,
  uid: string,
  remoteEventId: string | null,
  etag: string | null,
): Promise<void> {
  const existing = await db
    .prepare("SELECT id FROM calendar_event_maps WHERE calendar_id = ? AND uid = ?")
    .bind(calendarId, uid)
    .first<{ id: number }>();
  const now = new Date().toISOString();
  if (existing) {
    await db
      .prepare("UPDATE calendar_event_maps SET remote_event_id = ?, etag = ?, updated_at = ? WHERE id = ?")
      .bind(remoteEventId, etag, now, existing.id)
      .run();
    return;
  }
  await db
    .prepare(
      "INSERT INTO calendar_event_maps (session_id, calendar_id, uid, remote_event_id, etag, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(sessionId, calendarId, uid, remoteEventId, etag, now)
    .run();
}

export async function listMaps(db: D1Database, sessionId: string) {
  const result = await db
    .prepare("SELECT calendar_id, uid, remote_event_id, etag FROM calendar_event_maps WHERE session_id = ?")
    .bind(sessionId)
    .all<{ calendar_id: string; uid: string; remote_event_id: string | null; etag: string | null }>();
  return result.results ?? [];
}

export async function deleteMap(db: D1Database, calendarId: string, uid: string): Promise<void> {
  await db.prepare("DELETE FROM calendar_event_maps WHERE calendar_id = ? AND uid = ?").bind(calendarId, uid).run();
}

export function requireEncryptionKey(env: Env): string {
  if (!env.TOKEN_ENCRYPTION_KEY) {
    throw new Error("TOKEN_ENCRYPTION_KEY is not set");
  }
  return env.TOKEN_ENCRYPTION_KEY;
}
