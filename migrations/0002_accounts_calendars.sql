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

CREATE INDEX IF NOT EXISTS idx_accounts_session ON accounts(session_id);
CREATE INDEX IF NOT EXISTS idx_calendars_session ON calendars(session_id);
CREATE INDEX IF NOT EXISTS idx_calendar_event_maps_session ON calendar_event_maps(session_id);
