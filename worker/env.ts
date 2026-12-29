export type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  SESSION_SECRET?: string;
  APP_URL?: string;
};

export type CalendarEvent = {
  uid: string;
  title: string;
  description: string;
  location: string;
  start: string;
  end: string;
  allDay: boolean;
  rrule: string | null;
  updated: string | null;
  etag: string | null;
  href?: string;
  googleEventId?: string;
};

export type PublicStatus = {
  googleConfigured: boolean;
  encryptionConfigured: boolean;
  sessionConfigured: boolean;
  appUrl: string;
  google: { connected: boolean; email: string | null; calendarId: string | null };
  apple: { connected: boolean; appleId: string | null; calendarUrl: string | null; calendarName: string | null };
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncMessage: string | null;
};
