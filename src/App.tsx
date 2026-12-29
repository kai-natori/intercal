import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  connectApple,
  disconnect,
  getCalendars,
  getEvents,
  getStatus,
  runSync,
  saveCalendars,
  type EventPreview,
  type StatusResponse,
} from "@/lib/api";
import { CalendarDays, Link2, RefreshCw, ShieldAlert } from "lucide-react";

function formatWhen(value: string, allDay: boolean) {
  if (allDay) return value.slice(0, 10);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export default function App() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [appleId, setAppleId] = useState("");
  const [applePassword, setApplePassword] = useState("");
  const [googleCalendars, setGoogleCalendars] = useState<Array<{ id: string; name: string }>>([]);
  const [appleCalendars, setAppleCalendars] = useState<Array<{ url: string; name: string }>>([]);
  const [events, setEvents] = useState<{ google: EventPreview[]; apple: EventPreview[] }>({ google: [], apple: [] });

  const queryNote = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const google = params.get("google");
    if (google === "connected") return "Google Calendar is connected.";
    if (google === "denied") return "Google sign-in was cancelled.";
    if (google === "error" || google === "invalid" || google === "session") return "Google sign-in did not finish. Try again.";
    return null;
  }, []);

  async function refresh() {
    const next = await getStatus();
    setStatus(next);
    if (next.google.connected || next.apple.connected) {
      try {
        const calendars = await getCalendars();
        setGoogleCalendars(calendars.google);
        setAppleCalendars(calendars.apple);
      } catch {
        // Calendar lists need a live connection; status still renders.
      }
      try {
        setEvents(await getEvents());
      } catch {
        setEvents({ google: [], apple: [] });
      }
    }
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load status"));
  }, []);

  async function onAppleConnect(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await connectApple(appleId, applePassword);
      setApplePassword("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect Apple Calendar");
    } finally {
      setBusy(false);
    }
  }

  async function onSync() {
    setBusy(true);
    setError(null);
    try {
      await runSync();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setBusy(false);
    }
  }

  const setupBlocked = Boolean(status && status.missing.length > 0);

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="size-5" />
            <div>
              <p className="font-heading text-lg font-medium">Intercal</p>
              <p className="text-muted-foreground text-sm">Google Calendar and Apple Calendar sync</p>
            </div>
          </div>
          <Badge variant="secondary">Cloudflare Workers</Badge>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
        {queryNote ? (
          <Alert>
            <Link2 />
            <AlertTitle>Google</AlertTitle>
            <AlertDescription>{queryNote}</AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <ShieldAlert />
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {setupBlocked ? (
          <Alert>
            <ShieldAlert />
            <AlertTitle>This deployment still needs secrets</AlertTitle>
            <AlertDescription>
              Set {status?.missing.join(", ")} with Wrangler. The app never ships real client IDs or passwords.
            </AlertDescription>
          </Alert>
        ) : null}

        <section className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Google Calendar</CardTitle>
              <CardDescription>OAuth 2.0. You sign in with Google; Intercal stores encrypted tokens in D1.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {status?.google.connected ? (
                <>
                  <p className="text-sm">Connected as {status.google.email ?? "Google account"}</p>
                  <Button
                    variant="outline"
                    onClick={async () => {
                      await disconnect("google");
                      await refresh();
                    }}
                  >
                    Disconnect Google
                  </Button>
                </>
              ) : status?.googleConfigured ? (
                <Button asChild>
                  <a href="/api/auth/google">Connect Google Calendar</a>
                </Button>
              ) : (
                <Button disabled>Connect Google Calendar</Button>
              )}
              {!status?.googleConfigured ? (
                <p className="text-muted-foreground text-sm">
                  Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before Google sign-in can start.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Apple Calendar</CardTitle>
              <CardDescription>
                Apple has no public calendar OAuth for third-party web apps. Intercal uses iCloud CalDAV with an
                app-specific password.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {status?.apple.connected ? (
                <div className="flex flex-col gap-3">
                  <p className="text-sm">Connected as {status.apple.appleId}</p>
                  <Button
                    variant="outline"
                    onClick={async () => {
                      await disconnect("apple");
                      await refresh();
                    }}
                  >
                    Disconnect Apple
                  </Button>
                </div>
              ) : (
                <form className="flex flex-col gap-3" onSubmit={onAppleConnect}>
                  <div className="grid gap-1.5">
                    <Label htmlFor="apple-id">Apple ID email</Label>
                    <Input
                      id="apple-id"
                      type="email"
                      autoComplete="username"
                      value={appleId}
                      onChange={(event) => setAppleId(event.target.value)}
                      required
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="apple-password">App-specific password</Label>
                    <Input
                      id="apple-password"
                      type="password"
                      autoComplete="current-password"
                      value={applePassword}
                      onChange={(event) => setApplePassword(event.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" disabled={busy || !status?.encryptionConfigured}>
                    Connect Apple Calendar
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Calendars to sync</CardTitle>
            <CardDescription>Pick one Google calendar and one iCloud calendar. Sync is two-way for those two.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Google calendar</Label>
              <Select
                value={status?.google.calendarId ?? undefined}
                onValueChange={async (value) => {
                  await saveCalendars({ googleCalendarId: value });
                  await refresh();
                }}
                disabled={!status?.google.connected}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Connect Google first" />
                </SelectTrigger>
                <SelectContent>
                  {googleCalendars.map((calendar) => (
                    <SelectItem key={calendar.id} value={calendar.id}>
                      {calendar.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Apple calendar</Label>
              <Select
                value={status?.apple.calendarUrl ?? undefined}
                onValueChange={async (value) => {
                  const match = appleCalendars.find((calendar) => calendar.url === value);
                  await saveCalendars({ appleCalendarUrl: value, appleCalendarName: match?.name });
                  await refresh();
                }}
                disabled={!status?.apple.connected}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Connect Apple first" />
                </SelectTrigger>
                <SelectContent>
                  {appleCalendars.map((calendar) => (
                    <SelectItem key={calendar.url} value={calendar.url}>
                      {calendar.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sync</CardTitle>
            <CardDescription>
              Creates missing events on the other calendar, updates the newer copy, and removes a mapped event if it
              disappeared on one side.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={onSync} disabled={busy || !status?.google.connected || !status?.apple.connected}>
                <RefreshCw className={busy ? "animate-spin" : ""} />
                Sync now
              </Button>
              {status?.lastSyncAt ? (
                <p className="text-muted-foreground text-sm">
                  Last sync {new Date(status.lastSyncAt).toLocaleString()} — {status.lastSyncMessage}
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">No sync has run in this browser session yet.</p>
              )}
            </div>
            <Separator />
            <div className="grid gap-4 md:grid-cols-2">
              <EventList title="Google events" events={events.google} />
              <EventList title="Apple events" events={events.apple} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Limits</CardTitle>
            <CardDescription>Please read these before you rely on Intercal for a live calendar.</CardDescription>
          </CardHeader>
          <CardContent className="text-muted-foreground space-y-2 text-sm">
            <p>Apple does not offer calendar OAuth for third-party web apps. You must create an app-specific password at appleid.apple.com.</p>
            <p>The Apple ID password is encrypted with TOKEN_ENCRYPTION_KEY and stored in this deployment’s D1 database. Anyone who can read that database and the key can use the calendar.</p>
            <p>Google refresh tokens are stored the same way. Revoke access from your Google account if you disconnect or retire the Worker.</p>
            <p>Sync covers title, time, location, description, and simple recurrence rules in a window of 30 days back and 180 days ahead. Attendees, reminders, attachments, and exception instances may not round-trip.</p>
            <p>Each browser session is independent. There is no Intercal user account beyond the signed cookie.</p>
          </CardContent>
        </Card>

        {status?.logs?.length ? (
          <Card>
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {status.logs.map((log) => (
                <p key={`${log.created_at}-${log.message}`}>
                  <span className="text-muted-foreground">{new Date(log.created_at).toLocaleString()}</span> — {log.message}
                </p>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </main>
    </div>
  );
}

function EventList({ title, events }: { title: string; events: EventPreview[] }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {events.length === 0 ? (
        <p className="text-muted-foreground text-sm">No events loaded.</p>
      ) : (
        <ul className="space-y-2">
          {events.map((event) => (
            <li key={event.uid} className="rounded-lg border px-3 py-2">
              <p className="text-sm font-medium">{event.title}</p>
              <p className="text-muted-foreground text-xs">
                {formatWhen(event.start, event.allDay)}
                {event.location ? ` · ${event.location}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
