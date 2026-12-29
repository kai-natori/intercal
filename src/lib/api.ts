export type AccountView = {
  id: string;
  provider: "google" | "apple";
  label: string;
  calendars: Array<{ id: string; name: string; enabled: boolean }>;
};

export type StatusResponse = {
  deploymentMode: "hosted" | "selfhost";
  googleConfigured: boolean;
  encryptionConfigured: boolean;
  sessionConfigured: boolean;
  accessConfigured: boolean;
  accessEmail: string | null;
  appUrl: string;
  plan: "free" | "paid";
  limits: { accounts: number; calendars: number };
  billingCheckoutUrl: string;
  paidPlanPriceLabel: string;
  accounts: AccountView[];
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncMessage: string | null;
  missing: string[];
  logs: Array<{ created_at: string; level: string; message: string }>;
  signedIn: boolean;
  error?: string;
};

export type EventPreview = {
  uid: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
};

export type EventGroup = {
  calendarId: string;
  name: string;
  account: string;
  provider: "google" | "apple";
  events: EventPreview[];
};

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export async function getStatus(): Promise<StatusResponse> {
  const response = await fetch("/api/status", { credentials: "include" });
  return (await response.json()) as StatusResponse;
}

export async function connectApple(appleId: string, password: string) {
  return parse<{ ok: boolean }>(
    await fetch("/api/auth/apple", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appleId, password }),
    }),
  );
}

export async function disconnectAccount(accountId: string) {
  return parse(
    await fetch(`/api/accounts/${accountId}/disconnect`, {
      method: "POST",
      credentials: "include",
    }),
  );
}

export async function refreshAccount(accountId: string) {
  return parse(
    await fetch(`/api/accounts/${accountId}/refresh`, {
      method: "POST",
      credentials: "include",
    }),
  );
}

export async function setCalendarEnabled(calendarId: string, enabled: boolean) {
  return parse(
    await fetch(`/api/calendars/${calendarId}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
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
  return parse<{ calendars: EventGroup[] }>(await fetch("/api/events", { credentials: "include" }));
}
