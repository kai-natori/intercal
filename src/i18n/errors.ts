import { interpolate, messages, type Locale } from "@/i18n/messages";

const EXACT: Record<string, keyof typeof messages.en> = {
  "Cloudflare Access sign-in is required": "errAccessRequired",
  "Sign-in required": "errSignInRequired",
  "Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.": "errGoogleOauth",
  "Set TOKEN_ENCRYPTION_KEY before connecting Apple Calendar.": "errEncryption",
  "Apple ID and app-specific password are required": "errAppleRequired",
  "iCloud rejected the Apple ID or app-specific password": "errAppleRejected",
  "Could not connect to iCloud": "errAppleConnect",
  "Account not found": "errAccountMissing",
  "Enable at least two calendars to sync": "errEnableTwo",
  "Could not load events": "errLoadEvents",
  "Could not refresh calendars": "couldNotRefresh",
  "Could not connect Apple Calendar": "couldNotConnectApple",
  "Could not load status": "couldNotLoadStatus",
  "Could not update calendar": "couldNotUpdateCalendar",
  "Sync failed": "syncFailed",
};

export function translateError(locale: Locale, message: string) {
  const exact = EXACT[message];
  if (exact) return messages[locale][exact];

  const accountLimit = message.match(/^This plan allows (\d+) connected accounts\.$/);
  if (accountLimit) return interpolate(messages[locale].errAccountLimit, { count: accountLimit[1] });

  const calendarLimit = message.match(/^This plan allows (\d+) calendars in sync\.$/);
  if (calendarLimit) return interpolate(messages[locale].errCalendarLimit, { count: calendarLimit[1] });

  const requestFailed = message.match(/^Request failed \((\d+)\)$/);
  if (requestFailed) return interpolate(messages[locale].requestFailed, { status: requestFailed[1] });

  return message;
}

export function translateSyncMessage(locale: Locale, message: string) {
  const match = message.match(
    /^Synced (\d+) calendars\. Created (\d+), updated (\d+), deleted (\d+), unchanged (\d+)\.$/,
  );
  if (!match) return message;
  return interpolate(messages[locale].syncSummary, {
    calendars: match[1],
    created: match[2],
    updated: match[3],
    deleted: match[4],
    unchanged: match[5],
  });
}
