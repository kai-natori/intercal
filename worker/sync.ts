import {
  addLog,
  deleteMap,
  getConnection,
  listMaps,
  updateConnection,
  upsertMap,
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

export async function runSync(env: Env, sessionId: string) {
  const row = await getConnection(env.DB, sessionId);
  if (!row?.google_refresh_token_enc && !row?.google_access_token_enc) {
    throw new Error("Connect Google Calendar first");
  }
  if (!row.apple_password_enc) throw new Error("Connect Apple Calendar first");
  const googleCalendarId = row.google_calendar_id || "primary";
  const appleCalendarUrl = row.apple_calendar_url;
  if (!appleCalendarUrl) throw new Error("Choose an Apple calendar first");

  const { timeMin, timeMax } = windowBounds();
  const [googleEvents, appleEvents, maps] = await Promise.all([
    listGoogleEvents(env, sessionId, googleCalendarId, timeMin, timeMax),
    listAppleEvents(env, sessionId, appleCalendarUrl, timeMin, timeMax),
    listMaps(env.DB, sessionId),
  ]);

  const googleByUid = new Map(googleEvents.map((event) => [event.uid, event]));
  const appleByUid = new Map(appleEvents.map((event) => [event.uid, event]));
  const mapByUid = new Map(maps.map((item) => [item.uid, item]));
  const uids = new Set([...googleByUid.keys(), ...appleByUid.keys(), ...mapByUid.keys()]);

  let created = 0;
  let updated = 0;
  let deleted = 0;
  let skipped = 0;

  for (const uid of uids) {
    const google = googleByUid.get(uid);
    const apple = appleByUid.get(uid);
    const mapped = mapByUid.get(uid);

    try {
      if (google && !apple) {
        if (mapped?.apple_href) {
          await deleteGoogleEvent(env, sessionId, googleCalendarId, google.googleEventId!);
          await deleteMap(env.DB, sessionId, uid);
          deleted += 1;
        } else {
          const written = await putAppleEvent(env, sessionId, appleCalendarUrl, google);
          await upsertMap(env.DB, sessionId, uid, {
            google_event_id: google.googleEventId,
            google_etag: google.etag,
            apple_href: written.href,
            apple_etag: written.etag,
          });
          created += 1;
        }
        continue;
      }

      if (apple && !google) {
        if (mapped?.google_event_id) {
          if (apple.href) await deleteAppleEvent(env, sessionId, apple.href, apple.etag);
          await deleteMap(env.DB, sessionId, uid);
          deleted += 1;
        } else {
          const createdEvent = await createGoogleEvent(env, sessionId, googleCalendarId, apple);
          await upsertMap(env.DB, sessionId, uid, {
            google_event_id: createdEvent.id,
            google_etag: createdEvent.etag ?? null,
            apple_href: apple.href,
            apple_etag: apple.etag,
          });
          created += 1;
        }
        continue;
      }

      if (google && apple) {
        if (sameEvent(google, apple)) {
          await upsertMap(env.DB, sessionId, uid, {
            google_event_id: google.googleEventId,
            google_etag: google.etag,
            apple_href: apple.href,
            apple_etag: apple.etag,
          });
          skipped += 1;
          continue;
        }
        if (newer(google.updated, apple.updated)) {
          const written = await putAppleEvent(env, sessionId, appleCalendarUrl, {
            ...google,
            href: apple.href,
            etag: apple.etag,
          });
          await upsertMap(env.DB, sessionId, uid, {
            google_event_id: google.googleEventId,
            google_etag: google.etag,
            apple_href: written.href,
            apple_etag: written.etag,
          });
        } else {
          await updateGoogleEvent(env, sessionId, googleCalendarId, google.googleEventId!, apple);
          await upsertMap(env.DB, sessionId, uid, {
            google_event_id: google.googleEventId,
            apple_href: apple.href,
            apple_etag: apple.etag,
          });
        }
        updated += 1;
        continue;
      }

      if (!google && !apple && mapped) {
        await deleteMap(env.DB, sessionId, uid);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown sync error";
      await addLog(env.DB, sessionId, "error", `${uid}: ${message}`);
    }
  }

  const summary = `Created ${created}, updated ${updated}, deleted ${deleted}, unchanged ${skipped}. Window: 30 days back, 180 days ahead.`;
  await updateConnection(env.DB, sessionId, {
    last_sync_at: new Date().toISOString(),
    last_sync_status: "ok",
    last_sync_message: summary,
  });
  await addLog(env.DB, sessionId, "info", summary);
  return { created, updated, deleted, skipped, summary, googleCount: googleEvents.length, appleCount: appleEvents.length };
}

export async function previewEvents(env: Env, sessionId: string) {
  const row = await getConnection(env.DB, sessionId);
  const { timeMin, timeMax } = windowBounds();
  const google =
    row?.google_access_token_enc || row?.google_refresh_token_enc
      ? await listGoogleEvents(env, sessionId, row.google_calendar_id || "primary", timeMin, timeMax)
      : [];
  const apple =
    row?.apple_calendar_url && row.apple_password_enc
      ? await listAppleEvents(env, sessionId, row.apple_calendar_url, timeMin, timeMax)
      : [];
  return {
    google: google.slice(0, 50).map(publicEvent),
    apple: apple.slice(0, 50).map(publicEvent),
  };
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
