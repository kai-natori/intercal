export type StatusResponse = {
  googleConfigured: boolean;
  encryptionConfigured: boolean;
  sessionConfigured: boolean;
  appUrl: string;
  missing: string[];
  google: { connected: boolean; email: string | null; calendarId: string | null };
  apple: { connected: boolean; appleId: string | null; calendarUrl: string | null; calendarName: string | null };
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncMessage: string | null;
  logs: Array<{ created_at: string; level: string; message: string }>;
};

export type EventPreview = {
  uid: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
};

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export async function getStatus(): Promise<StatusResponse> {
  return parse(await fetch("/api/status", { credentials: "include" }));
}

export async function connectApple(appleId: string, password: string) {
  return parse<{ ok: boolean; calendars: Array<{ url: string; name: string }> }>(
    await fetch("/api/auth/apple", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appleId, password }),
    }),
  );
}

export async function disconnect(provider: "google" | "apple") {
  return parse(
    await fetch(`/api/auth/${provider}/disconnect`, {
      method: "POST",
      credentials: "include",
    }),
  );
}

export async function getCalendars() {
  return parse<{ google: Array<{ id: string; name: string; primary: boolean }>; apple: Array<{ url: string; name: string }> }>(
    await fetch("/api/calendars", { credentials: "include" }),
  );
}

export async function saveCalendars(body: { googleCalendarId?: string; appleCalendarUrl?: string; appleCalendarName?: string }) {
  return parse(
    await fetch("/api/calendars", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function runSync() {
  return parse<{ summary: string }>(
    await fetch("/api/sync", {
      method: "POST",
      credentials: "include",
    }),
  );
}

export async function getEvents() {
  return parse<{ google: EventPreview[]; apple: EventPreview[] }>(await fetch("/api/events", { credentials: "include" }));
}
