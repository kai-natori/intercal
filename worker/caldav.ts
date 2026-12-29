import { decryptSecret, encryptSecret } from "./crypto";
import {
  getAccount,
  requireEncryptionKey,
  upsertAccount,
  upsertCalendar,
  type AccountRow,
} from "./db";
import type { CalendarEvent, Env } from "./env";
import { buildIcs, parseVevents } from "./ics";

const ICLOUD_ROOT = "https://caldav.icloud.com/";

function isIcloudHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "icloud.com" || host.endsWith(".icloud.com");
  } catch {
    return false;
  }
}

function xmlEscape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function decodeXml(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function tagContents(xml: string, localName: string): string[] {
  const re = new RegExp(`<(?:[\\w.-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${localName}>`, "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) out.push(match[1] ?? "");
  return out;
}

function firstHref(xml: string): string | null {
  const hrefs = tagContents(xml, "href");
  return hrefs[0] ? decodeXml(hrefs[0].trim()) : null;
}

function resolveUrl(base: string, href: string): string {
  return new URL(href, base).toString();
}

async function davFetch(
  url: string,
  appleId: string,
  password: string,
  init: RequestInit & { depth?: string } = {},
): Promise<Response> {
  if (!isIcloudHost(url)) {
    throw new Error("Refusing CalDAV request to a non-iCloud host");
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Basic ${btoa(`${appleId}:${password}`)}`);
  headers.set("User-Agent", "Intercal/0.1");
  if (init.depth) headers.set("Depth", init.depth);
  let current = url;
  for (let i = 0; i < 5; i += 1) {
    const response = await fetch(current, { ...init, headers, redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("Location");
      if (!location) return response;
      current = resolveUrl(current, location);
      if (!isIcloudHost(current)) throw new Error("iCloud redirected to an unexpected host");
      continue;
    }
    return response;
  }
  throw new Error("Too many iCloud redirects");
}

async function propfind(url: string, appleId: string, password: string, body: string, depth: string): Promise<string> {
  const response = await davFetch(url, appleId, password, {
    method: "PROPFIND",
    depth,
    headers: { "Content-Type": "application/xml; charset=utf-8" },
    body,
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error("iCloud rejected the Apple ID or app-specific password");
  }
  if (!response.ok && response.status !== 207) {
    throw new Error(`Could not reach iCloud CalDAV (${response.status})`);
  }
  return response.text();
}

export async function discoverIcloud(appleId: string, password: string) {
  const principalXml = await propfind(
    ICLOUD_ROOT,
    appleId,
    password,
    `<?xml version="1.0" encoding="utf-8"?>
     <d:propfind xmlns:d="DAV:">
       <d:prop><d:current-user-principal/></d:prop>
     </d:propfind>`,
    "0",
  );
  const principalHref = firstHref(tagContents(principalXml, "current-user-principal")[0] ?? principalXml);
  if (!principalHref) throw new Error("Could not discover the iCloud CalDAV principal");
  const principalUrl = resolveUrl(ICLOUD_ROOT, principalHref);

  const homeXml = await propfind(
    principalUrl,
    appleId,
    password,
    `<?xml version="1.0" encoding="utf-8"?>
     <d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
       <d:prop><c:calendar-home-set/></d:prop>
     </d:propfind>`,
    "0",
  );
  const homeHref = firstHref(tagContents(homeXml, "calendar-home-set")[0] ?? homeXml);
  if (!homeHref) throw new Error("Could not discover the iCloud calendar home");
  const homeUrl = resolveUrl(principalUrl, homeHref);
  return { principalUrl, homeUrl };
}

async function listAppleCalendarsAt(homeUrl: string, appleId: string, password: string) {
  const xml = await propfind(
    homeUrl,
    appleId,
    password,
    `<?xml version="1.0" encoding="utf-8"?>
     <d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
       <d:prop>
         <d:displayname/>
         <d:resourcetype/>
         <c:supported-calendar-component-set/>
       </d:prop>
     </d:propfind>`,
    "1",
  );
  const responses = tagContents(xml, "response");
  const calendars: Array<{ url: string; name: string }> = [];
  for (const block of responses) {
    const href = firstHref(block);
    if (!href) continue;
    const isCalendar = /<(?:[\w.-]+:)?calendar[\s/>]/i.test(block);
    const supportsEvents = /VEVENT/i.test(block) || !/supported-calendar-component-set/i.test(block);
    if (!isCalendar || !supportsEvents) continue;
    const name = decodeXml(tagContents(block, "displayname")[0]?.trim() || "Calendar");
    calendars.push({ url: resolveUrl(homeUrl, href), name });
  }
  return calendars;
}

export async function connectApple(env: Env, sessionId: string, appleId: string, password: string) {
  const discovered = await discoverIcloud(appleId, password);
  const calendars = await listAppleCalendarsAt(discovered.homeUrl, appleId, password);
  const key = requireEncryptionKey(env);
  const account = await upsertAccount(env.DB, sessionId, "apple", appleId, {
    apple_password_enc: await encryptSecret(password, key),
    apple_principal_url: discovered.principalUrl,
    apple_home_url: discovered.homeUrl,
  });
  calendars.forEach(() => undefined);
  for (const [index, calendar] of calendars.entries()) {
    await upsertCalendar(env.DB, sessionId, account.id, calendar.url, calendar.name, index === 0);
  }
  return { account, calendars };
}

async function appleCreds(env: Env, account: AccountRow) {
  if (!account.apple_password_enc || !account.apple_home_url) {
    throw new Error("Apple Calendar is not connected");
  }
  const password = await decryptSecret(account.apple_password_enc, requireEncryptionKey(env));
  return { appleId: account.label, password, homeUrl: account.apple_home_url };
}

export async function refreshAppleCalendars(env: Env, sessionId: string, accountId: string) {
  const account = await getAccount(env.DB, sessionId, accountId);
  if (!account || account.provider !== "apple") throw new Error("Apple account not found");
  const { appleId, password, homeUrl } = await appleCreds(env, account);
  const calendars = await listAppleCalendarsAt(homeUrl, appleId, password);
  for (const calendar of calendars) {
    await upsertCalendar(env.DB, sessionId, account.id, calendar.url, calendar.name, false);
  }
  return calendars;
}

export async function listAppleEvents(
  env: Env,
  account: AccountRow,
  calendarUrl: string,
  timeMin: string,
  timeMax: string,
): Promise<CalendarEvent[]> {
  const { appleId, password } = await appleCreds(env, account);
  if (!isIcloudHost(calendarUrl)) throw new Error("Apple calendar URL is not on iCloud");
  const start = timeMin.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const end = timeMax.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const response = await davFetch(calendarUrl, appleId, password, {
    method: "REPORT",
    depth: "1",
    headers: { "Content-Type": "application/xml; charset=utf-8" },
    body: `<?xml version="1.0" encoding="utf-8"?>
      <c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
        <d:prop>
          <d:getetag/>
          <c:calendar-data/>
        </d:prop>
        <c:filter>
          <c:comp-filter name="VCALENDAR">
            <c:comp-filter name="VEVENT">
              <c:time-range start="${xmlEscape(start)}" end="${xmlEscape(end)}"/>
            </c:comp-filter>
          </c:comp-filter>
        </c:filter>
      </c:calendar-query>`,
  });
  if (!response.ok && response.status !== 207) {
    throw new Error(`Could not list Apple events (${response.status})`);
  }
  const xml = await response.text();
  const events: CalendarEvent[] = [];
  for (const block of tagContents(xml, "response")) {
    const href = firstHref(block);
    const etag = decodeXml(tagContents(block, "getetag")[0]?.replaceAll('"', "").trim() || "");
    const data = decodeXml(tagContents(block, "calendar-data")[0] ?? "");
    if (!data) continue;
    for (const event of parseVevents(data)) {
      events.push({
        ...event,
        href: href ? resolveUrl(calendarUrl, href) : undefined,
        etag: etag || null,
      });
    }
  }
  return events;
}

export async function putAppleEvent(env: Env, account: AccountRow, calendarUrl: string, event: CalendarEvent) {
  const { appleId, password } = await appleCreds(env, account);
  const href =
    event.href ??
    resolveUrl(calendarUrl.endsWith("/") ? calendarUrl : `${calendarUrl}/`, `${encodeURIComponent(event.uid)}.ics`);
  if (!isIcloudHost(href)) throw new Error("Apple event URL is not on iCloud");
  const headers: Record<string, string> = { "Content-Type": "text/calendar; charset=utf-8" };
  if (event.etag) headers["If-Match"] = event.etag;
  const response = await davFetch(href, appleId, password, {
    method: "PUT",
    headers,
    body: buildIcs(event),
  });
  if (!response.ok && response.status !== 201 && response.status !== 204) {
    throw new Error(`Could not write Apple event (${response.status})`);
  }
  return { href, etag: response.headers.get("ETag") };
}

export async function deleteAppleEvent(env: Env, account: AccountRow, href: string, etag?: string | null) {
  const { appleId, password } = await appleCreds(env, account);
  if (!isIcloudHost(href)) throw new Error("Apple event URL is not on iCloud");
  const headers: Record<string, string> = {};
  if (etag) headers["If-Match"] = etag;
  const response = await davFetch(href, appleId, password, { method: "DELETE", headers });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Could not delete Apple event (${response.status})`);
  }
}
