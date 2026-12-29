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
  last_sync_message TEXT,
  FOREIGN KEY (session_id) REFERENCES sessions(id)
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

CREATE INDEX IF NOT EXISTS idx_event_maps_session ON event_maps(session_id);
CREATE INDEX IF NOT EXISTS idx_sync_logs_session ON sync_logs(session_id);
