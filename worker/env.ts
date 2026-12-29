export type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  SESSION_SECRET?: string;
  APP_URL?: string;
  DEPLOYMENT_MODE?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  BILLING_CHECKOUT_URL?: string;
  PAID_PLAN_PRICE_LABEL?: string;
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

export type PlanId = "free" | "paid";

export const PLAN_LIMITS = {
  free: { accounts: 2, calendars: 4 },
  paid: { accounts: 25, calendars: 50 },
  selfhost: { accounts: 25, calendars: 50 },
} as const;
