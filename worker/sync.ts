import {
  addLog,
  deleteMap,
  getAccount,
  getSyncState,
  listAccounts,
  listCalendars,
  listMaps,
  updateSyncState,
  upsertMap,
  type AccountRow,
  type CalendarRow,
} from "./db";
import type { CalendarEvent, Env } from "./env";
import {
  createGoogleEvent,
  deleteGoogleEvent,
  listGoogleEvents,
  updateGoogleEvent,
} from "./google";
import { deleteAppleEvent, listAppleEvents, putAppleEvent } from "./caldav";

function windowBounds() {
  const now = Date.now();
  return {
    timeMin: new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString(),
    timeMax: new Date(now + 180 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

function newer(a: string | null, b: string | null): boolean {
  if (!a) return false;
  if (!b) return true;
  return new Date(a).getTime() >= new Date(b).getTime();
}

function sameEvent(a: CalendarEvent, b: CalendarEvent): boolean {
  return (
    a.title === b.title &&
    a.description === b.description &&
    a.location === b.location &&
    a.start === b.start &&
    a.end === b.end &&
    a.allDay === b.allDay &&
    (a.rrule ?? "") === (b.rrule ?? "")
  );
}

type LoadedCalendar = {
  calendar: CalendarRow;
  account: AccountRow;
  events: CalendarEvent[];
};

async function loadCalendarEvents(env: Env, sessionId: string, calendar: CalendarRow, timeMin: string, timeMax: string) {
  const account = await getAccount(env.DB, sessionId, calendar.account_id);
  if (!account) throw new Error(`Account missing for calendar ${calendar.name}`);
  const events =
    account.provider === "google"
      ? await listGoogleEvents(env, account, calendar.remote_id, timeMin, timeMax)
      : await listAppleEvents(env, account, calendar.remote_id, timeMin, timeMax);
  return { calendar, account, events };
}

async function writeEvent(env: Env, loaded: LoadedCalendar, event: CalendarEvent, existing?: CalendarEvent) {
  if (loaded.account.provider === "google") {
    if (existing?.googleEventId) {
      const updated = await updateGoogleEvent(env, loaded.account, loaded.calendar.remote_id, existing.googleEventId, event);
      return { remoteEventId: updated.id, etag: updated.etag ?? null };
    }
    const created = await createGoogleEvent(env, loaded.account, loaded.calendar.remote_id, event);
    return { remoteEventId: created.id, etag: created.etag ?? null };
  }
  const written = await putAppleEvent(env, loaded.account, loaded.calendar.remote_id, {
    ...event,
    href: existing?.href,
    etag: existing?.etag ?? null,
  });
  return { remoteEventId: written.href, etag: written.etag ?? null };
}

async function removeEvent(env: Env, loaded: LoadedCalendar, event: CalendarEvent) {
  if (loaded.account.provider === "google") {
    if (event.googleEventId) {
      await deleteGoogleEvent(env, loaded.account, loaded.calendar.remote_id, event.googleEventId);
    }
    return;
  }
  if (event.href) await deleteAppleEvent(env, loaded.account, event.href, event.etag);
}

export async function runSync(env: Env, sessionId: string) {
  const enabled = (await listCalendars(env.DB, sessionId)).filter((calendar) => calendar.enabled === 1);
  if (enabled.length < 2) throw new Error("Enable at least two calendars to sync");

  const { timeMin, timeMax } = windowBounds();
  const loaded: LoadedCalendar[] = [];
  for (const calendar of enabled) {
    loaded.push(await loadCalendarEvents(env, sessionId, calendar, timeMin, timeMax));
  }
  const maps = await listMaps(env.DB, sessionId);
  const mapsByCalendar = new Map<string, Map<string, { remote_event_id: string | null }>>();
  for (const item of maps) {
    const bucket = mapsByCalendar.get(item.calendar_id) ?? new Map();
    bucket.set(item.uid, { remote_event_id: item.remote_event_id });
    mapsByCalendar.set(item.calendar_id, bucket);
  }

  const uids = new Set<string>();
  for (const item of loaded) {
    for (const event of item.events) uids.add(event.uid);
  }
  for (const item of maps) uids.add(item.uid);

  let created = 0;
  let updated = 0;
  let deleted = 0;
  let skipped = 0;

  for (const uid of uids) {
    try {
      const copies = loaded.map((item) => ({
        loaded: item,
        event: item.events.find((event) => event.uid === uid),
        mapped: mapsByCalendar.get(item.calendar.id)?.has(uid) ?? false,
      }));
      const present = copies.filter((copy) => copy.event);
      const missingMapped = copies.filter((copy) => !copy.event && copy.mapped);

      if (present.length === 0) {
        for (const copy of copies) await deleteMap(env.DB, copy.loaded.calendar.id, uid);
        continue;
      }

      if (missingMapped.length > 0 && present.length > 0) {
        for (const copy of present) {
          await removeEvent(env, copy.loaded, copy.event!);
          await deleteMap(env.DB, copy.loaded.calendar.id, uid);
        }
        for (const copy of missingMapped) await deleteMap(env.DB, copy.loaded.calendar.id, uid);
        deleted += 1;
        continue;
      }

      const winner = present.reduce((best, copy) => (newer(copy.event!.updated, best.event!.updated) ? copy : best));
      for (const copy of copies) {
        if (!copy.event) {
          const written = await writeEvent(env, copy.loaded, winner.event!);
          await upsertMap(env.DB, sessionId, copy.loaded.calendar.id, uid, written.remoteEventId, written.etag);
          created += 1;
          continue;
        }
        if (sameEvent(copy.event, winner.event!)) {
          await upsertMap(
            env.DB,
            sessionId,
            copy.loaded.calendar.id,
            uid,
            copy.event.googleEventId ?? copy.event.href ?? null,
            copy.event.etag,
          );
          skipped += 1;
          continue;
        }
        const written = await writeEvent(env, copy.loaded, winner.event!, copy.event);
        await upsertMap(env.DB, sessionId, copy.loaded.calendar.id, uid, written.remoteEventId, written.etag);
        updated += 1;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown sync error";
      await addLog(env.DB, sessionId, "error", `${uid}: ${message}`);
    }
  }

  const summary = `Synced ${enabled.length} calendars. Created ${created}, updated ${updated}, deleted ${deleted}, unchanged ${skipped}.`;
  await updateSyncState(env.DB, sessionId, {
    last_sync_at: new Date().toISOString(),
    last_sync_status: "ok",
    last_sync_message: summary,
  });
  await addLog(env.DB, sessionId, "info", summary);
  return { created, updated, deleted, skipped, summary, calendarCount: enabled.length };
}

export async function previewEvents(env: Env, sessionId: string) {
  const accounts = await listAccounts(env.DB, sessionId);
  const calendars = (await listCalendars(env.DB, sessionId)).filter((calendar) => calendar.enabled === 1);
  const { timeMin, timeMax } = windowBounds();
  const groups = [];
  for (const calendar of calendars) {
    const account = accounts.find((item) => item.id === calendar.account_id);
    if (!account) continue;
    try {
      const loaded = await loadCalendarEvents(env, sessionId, calendar, timeMin, timeMax);
      groups.push({
        calendarId: calendar.id,
        name: calendar.name,
        account: account.label,
        provider: account.provider,
        events: loaded.events.slice(0, 20).map(publicEvent),
      });
    } catch {
      groups.push({
        calendarId: calendar.id,
        name: calendar.name,
        account: account.label,
        provider: account.provider,
        events: [],
      });
    }
  }
  return { calendars: groups, lastSync: await getSyncState(env.DB, sessionId) };
}

function publicEvent(event: CalendarEvent) {
  return {
    uid: event.uid,
    title: event.title,
    start: event.start,
    end: event.end,
    allDay: event.allDay,
    location: event.location,
  };
}
