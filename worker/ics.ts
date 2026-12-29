import type { CalendarEvent } from "./env";

function unfold(ics: string): string {
  return ics.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function parseIcsDate(raw: string, params: string): { iso: string; allDay: boolean } {
  const allDay = /VALUE=DATE(?!-TIME)/i.test(params) || /^\d{8}$/.test(raw);
  if (allDay) {
    const y = raw.slice(0, 4);
    const m = raw.slice(4, 6);
    const d = raw.slice(6, 8);
    return { iso: `${y}-${m}-${d}`, allDay: true };
  }
  const match = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!match) return { iso: raw, allDay: false };
  const [, y, m, d, hh, mm, ss, z] = match;
  if (z) return { iso: `${y}-${m}-${d}T${hh}:${mm}:${ss}.000Z`, allDay: false };
  return { iso: `${y}-${m}-${d}T${hh}:${mm}:${ss}`, allDay: false };
}

function formatUtcStamp(date = new Date()): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function formatIcsDate(iso: string, allDay: boolean): { params: string; value: string } {
  if (allDay) {
    return { params: ";VALUE=DATE", value: iso.slice(0, 10).replaceAll("-", "") };
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { params: "", value: iso };
  }
  return { params: "", value: formatUtcStamp(date) };
}

export function parseVevents(ics: string): CalendarEvent[] {
  const text = unfold(ics);
  const blocks = text.split("BEGIN:VEVENT").slice(1);
  const events: CalendarEvent[] = [];
  for (const block of blocks) {
    const body = block.split("END:VEVENT")[0] ?? "";
    const lines = body.split(/\r?\n/).filter(Boolean);
    const fields = new Map<string, { params: string; value: string }>();
    for (const line of lines) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const left = line.slice(0, idx);
      const value = line.slice(idx + 1);
      const [name, ...paramParts] = left.split(";");
      fields.set(name.toUpperCase(), { params: paramParts.join(";"), value });
    }
    const uid = fields.get("UID")?.value;
    const dtstart = fields.get("DTSTART");
    if (!uid || !dtstart) continue;
    const start = parseIcsDate(dtstart.value, dtstart.params);
    const dtend = fields.get("DTEND");
    const end = dtend ? parseIcsDate(dtend.value, dtend.params) : start;
    events.push({
      uid,
      title: unescapeText(fields.get("SUMMARY")?.value ?? "(untitled)"),
      description: unescapeText(fields.get("DESCRIPTION")?.value ?? ""),
      location: unescapeText(fields.get("LOCATION")?.value ?? ""),
      start: start.iso,
      end: end.iso,
      allDay: start.allDay,
      rrule: fields.get("RRULE")?.value ?? null,
      updated: fields.get("LAST-MODIFIED")?.value ?? fields.get("DTSTAMP")?.value ?? null,
      etag: null,
    });
  }
  return events;
}

export function buildIcs(event: CalendarEvent): string {
  const start = formatIcsDate(event.start, event.allDay);
  const end = formatIcsDate(event.end, event.allDay);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Intercal//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${formatUtcStamp()}`,
    `DTSTART${start.params}:${start.value}`,
    `DTEND${end.params}:${end.value}`,
    `SUMMARY:${escapeText(event.title || "(untitled)")}`,
  ];
  if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.rrule) lines.push(`RRULE:${event.rrule}`);
  lines.push("END:VEVENT", "END:VCALENDAR", "");
  return lines.join("\r\n");
}

export function googleTimeToIso(value: { date?: string; dateTime?: string } | undefined): { iso: string; allDay: boolean } {
  if (!value) return { iso: new Date().toISOString(), allDay: false };
  if (value.date) return { iso: value.date, allDay: true };
  return { iso: value.dateTime ?? new Date().toISOString(), allDay: false };
}
