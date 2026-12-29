import type { Env } from "./env";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS connections (
  session_id TEXT PRIMARY KEY,
  google_email TEXT,
  google_refresh_token_enc TEXT,
  google_access_token_enc TEXT,
  google_token_expires_at TEXT,
  apple_id TEXT,
  apple_password_enc TEXT,
  apple_principal_url TEXT,
  apple_home_url TEXT,
  google_calendar_id TEXT,
  apple_calendar_url TEXT,
  apple_calendar_name TEXT,
  last_sync_at TEXT,
  last_sync_status TEXT,
  last_sync_message TEXT
);
CREATE TABLE IF NOT EXISTS event_maps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  google_event_id TEXT,
  apple_href TEXT,
  apple_etag TEXT,
  google_etag TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(session_id, uid)
);
CREATE TABLE IF NOT EXISTS sync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  level TEXT NOT NULL,
  message TEXT NOT NULL
);
`;

export type ConnectionRow = {
  session_id: string;
  google_email: string | null;
  google_refresh_token_enc: string | null;
  google_access_token_enc: string | null;
  google_token_expires_at: string | null;
  apple_id: string | null;
  apple_password_enc: string | null;
  apple_principal_url: string | null;
  apple_home_url: string | null;
  google_calendar_id: string | null;
  apple_calendar_url: string | null;
  apple_calendar_name: string | null;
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
    .prepare("INSERT INTO sessions (id, created_at, expires_at) VALUES (?, ?, ?)")
    .bind(id, now.toISOString(), expires.toISOString())
    .run();
  await db.prepare("INSERT INTO connections (session_id) VALUES (?)").bind(id).run();
}

export async function sessionValid(db: D1Database, id: string): Promise<boolean> {
  const row = await db.prepare("SELECT expires_at FROM sessions WHERE id = ?").bind(id).first<{ expires_at: string }>();
  if (!row) return false;
  return new Date(row.expires_at).getTime() > Date.now();
}

export async function getConnection(db: D1Database, sessionId: string): Promise<ConnectionRow | null> {
  return db.prepare("SELECT * FROM connections WHERE session_id = ?").bind(sessionId).first<ConnectionRow>();
}

export async function updateConnection(
  db: D1Database,
  sessionId: string,
  patch: Partial<Omit<ConnectionRow, "session_id">>,
): Promise<void> {
  const entries = Object.entries(patch);
  if (entries.length === 0) return;
  const sets = entries.map(([key]) => `${key} = ?`).join(", ");
  const values = entries.map(([, value]) => value);
  await db
    .prepare(`UPDATE connections SET ${sets} WHERE session_id = ?`)
    .bind(...values, sessionId)
    .run();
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
  uid: string,
  fields: { google_event_id?: string | null; apple_href?: string | null; apple_etag?: string | null; google_etag?: string | null },
): Promise<void> {
  const existing = await db
    .prepare("SELECT id FROM event_maps WHERE session_id = ? AND uid = ?")
    .bind(sessionId, uid)
    .first<{ id: number }>();
  const now = new Date().toISOString();
  if (existing) {
    await db
      .prepare(
        `UPDATE event_maps SET
          google_event_id = COALESCE(?, google_event_id),
          apple_href = COALESCE(?, apple_href),
          apple_etag = COALESCE(?, apple_etag),
          google_etag = COALESCE(?, google_etag),
          updated_at = ?
        WHERE session_id = ? AND uid = ?`,
      )
      .bind(
        fields.google_event_id ?? null,
        fields.apple_href ?? null,
        fields.apple_etag ?? null,
        fields.google_etag ?? null,
        now,
        sessionId,
        uid,
      )
      .run();
    return;
  }
  await db
    .prepare(
      `INSERT INTO event_maps (session_id, uid, google_event_id, apple_href, apple_etag, google_etag, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      sessionId,
      uid,
      fields.google_event_id ?? null,
      fields.apple_href ?? null,
      fields.apple_etag ?? null,
      fields.google_etag ?? null,
      now,
    )
    .run();
}

export async function listMaps(db: D1Database, sessionId: string) {
  const result = await db
    .prepare("SELECT uid, google_event_id, apple_href, apple_etag, google_etag FROM event_maps WHERE session_id = ?")
    .bind(sessionId)
    .all<{
      uid: string;
      google_event_id: string | null;
      apple_href: string | null;
      apple_etag: string | null;
      google_etag: string | null;
    }>();
  return result.results ?? [];
}

export async function deleteMap(db: D1Database, sessionId: string, uid: string): Promise<void> {
  await db.prepare("DELETE FROM event_maps WHERE session_id = ? AND uid = ?").bind(sessionId, uid).run();
}

export function requireEncryptionKey(env: Env): string {
  if (!env.TOKEN_ENCRYPTION_KEY) {
    throw new Error("TOKEN_ENCRYPTION_KEY is not set");
  }
  return env.TOKEN_ENCRYPTION_KEY;
}
