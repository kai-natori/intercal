import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  connectApple,
  disconnectAccount,
  getEvents,
  getStatus,
  refreshAccount,
  runSync,
  setCalendarEnabled,
  type EventGroup,
  type StatusResponse,
} from "@/lib/api";
import { Landing } from "@/Landing";
import { IntercalMark } from "@/components/IntercalMark";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link01Icon, RefreshIcon, Shield01Icon } from "@hugeicons/core-free-icons";

type View = "landing" | "sync" | "plans";

function viewFromPath(pathname: string): View {
  if (pathname.startsWith("/app")) return "sync";
  if (pathname.startsWith("/plans")) return "plans";
  return "landing";
}

function pathFor(view: View): string {
  if (view === "sync") return "/app";
  if (view === "plans") return "/plans";
  return "/";
}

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
  const [view, setView] = useState<View>(() => viewFromPath(window.location.pathname));
  const [appleId, setAppleId] = useState("");
  const [applePassword, setApplePassword] = useState("");
  const [events, setEvents] = useState<EventGroup[]>([]);

  const queryNote = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const google = params.get("google");
    if (google === "connected") return "Google account connected.";
    if (google === "denied") return "Google sign-in was cancelled.";
    if (google === "error" || google === "invalid" || google === "session") return "Google sign-in did not finish. Try again.";
    return null;
  }, []);

  async function refresh() {
    const next = await getStatus();
    setStatus(next);
    if (next.signedIn && next.accounts.some((account) => account.calendars.some((calendar) => calendar.enabled))) {
      try {
        setEvents((await getEvents()).calendars);
      } catch {
        setEvents([]);
      }
    } else {
      setEvents([]);
    }
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load status"));
  }, []);

  useEffect(() => {
    const onPop = () => setView(viewFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function go(next: View) {
    const path = pathFor(next);
    if (window.location.pathname !== path) window.history.pushState({}, "", path);
    setView(next);
  }

  async function onAppleConnect(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await connectApple(appleId, applePassword);
      setAppleId("");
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

  const enabledCount = status?.accounts.reduce((sum, account) => sum + account.calendars.filter((calendar) => calendar.enabled).length, 0) ?? 0;
  const needsAccess = status?.deploymentMode === "selfhost" && !status.signedIn;

  if (view === "landing") {
    return <Landing status={status} onOpenApp={() => go("sync")} onOpenPlans={() => go("plans")} />;
  }

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b border-border/80 bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <button type="button" className="flex items-center gap-2.5 text-left" onClick={() => go("landing")}>
            <IntercalMark className="size-9" />
            <div>
              <p className="font-heading text-lg font-semibold tracking-tight">Intercal</p>
              <p className="text-muted-foreground text-sm">Google and Apple calendars, many accounts</p>
            </div>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{status?.deploymentMode === "hosted" ? "Hosted" : "Self-host"}</Badge>
            <Button variant="outline" size="sm" onClick={() => go("landing")}>
              Home
            </Button>
            <Button variant={view === "sync" ? "default" : "outline"} size="sm" onClick={() => go("sync")}>
              Sync
            </Button>
            <Button variant={view === "plans" ? "default" : "outline"} size="sm" onClick={() => go("plans")}>
              Plans
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
        {queryNote ? (
          <Alert>
            <HugeiconsIcon icon={Link01Icon} />
            <AlertTitle>Google</AlertTitle>
            <AlertDescription>{queryNote}</AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <HugeiconsIcon icon={Shield01Icon} />
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {status && status.missing.length > 0 ? (
          <Alert>
            <HugeiconsIcon icon={Shield01Icon} />
            <AlertTitle>This deployment still needs configuration</AlertTitle>
            <AlertDescription>
              Set {status.missing.join(", ")}. The app never ships real client IDs, Access domains, or billing keys.
            </AlertDescription>
          </Alert>
        ) : null}

        {view === "plans" ? <PlansPanel status={status} /> : null}

        {view === "sync" && needsAccess ? <AccessGate status={status} /> : null}

        {view === "sync" && !needsAccess ? (
          <>
            {status?.deploymentMode === "selfhost" && status.accessEmail ? (
              <p className="text-muted-foreground text-sm">Signed in with Cloudflare Access as {status.accessEmail}.</p>
            ) : null}

            <section className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Google accounts</CardTitle>
                  <CardDescription>Add more than one Google account. Each account can expose several calendars.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {status?.accounts.filter((account) => account.provider === "google").length ? (
                    <AccountList
                      accounts={status.accounts.filter((account) => account.provider === "google")}
                      onChanged={refresh}
                      onError={setError}
                    />
                  ) : (
                    <p className="text-muted-foreground text-sm">No Google account is connected yet.</p>
                  )}
                  {status?.googleConfigured ? (
                    <Button asChild>
                      <a href="/api/auth/google">Add Google account</a>
                    </Button>
                  ) : (
                    <Button disabled>Add Google account</Button>
                  )}
                  {!status?.googleConfigured ? (
                    <p className="text-muted-foreground text-sm">Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before Google sign-in can start.</p>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Apple accounts</CardTitle>
                  <CardDescription>
                    Apple has no public calendar OAuth. Each iCloud account uses its own app-specific password.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {status?.accounts.filter((account) => account.provider === "apple").length ? (
                    <AccountList
                      accounts={status.accounts.filter((account) => account.provider === "apple")}
                      onChanged={refresh}
                      onError={setError}
                    />
                  ) : (
                    <p className="text-muted-foreground text-sm">No Apple account is connected yet.</p>
                  )}
                  <form className="flex flex-col gap-3" onSubmit={onAppleConnect}>
                    <div className="grid gap-1.5">
                      <Label htmlFor="apple-id">Apple ID email</Label>
                      <Input id="apple-id" type="email" value={appleId} onChange={(event) => setAppleId(event.target.value)} required />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="apple-password">App-specific password</Label>
                      <Input
                        id="apple-password"
                        type="password"
                        value={applePassword}
                        onChange={(event) => setApplePassword(event.target.value)}
                        required
                      />
                    </div>
                    <Button type="submit" disabled={busy || !status?.encryptionConfigured}>
                      Add Apple account
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </section>

            <Card>
              <CardHeader>
                <CardTitle>Calendars in sync</CardTitle>
                <CardDescription>
                  Turn on every calendar that should share events. Sync needs at least two enabled calendars.
                  {status ? ` This ${status.deploymentMode === "hosted" ? status.plan : "self-host"} limit is ${status.limits.calendars} calendars and ${status.limits.accounts} accounts.` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {status?.accounts.length ? (
                  status.accounts.map((account) => (
                    <div key={account.id} className="space-y-2">
                      <p className="text-sm font-medium">
                        {account.label} <span className="text-muted-foreground">({account.provider})</span>
                      </p>
                      {account.calendars.length === 0 ? (
                        <p className="text-muted-foreground text-sm">No calendars loaded for this account yet.</p>
                      ) : (
                        account.calendars.map((calendar) => (
                          <label key={calendar.id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                            <span className="text-sm">{calendar.name}</span>
                            <Switch
                              checked={calendar.enabled}
                              onCheckedChange={async (checked) => {
                                try {
                                  await setCalendarEnabled(calendar.id, checked);
                                  await refresh();
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : "Could not update calendar");
                                }
                              }}
                            />
                          </label>
                        ))
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground text-sm">Connect an account to choose calendars.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Sync</CardTitle>
                <CardDescription>Copies the newest version of each event onto every enabled calendar.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={onSync} disabled={busy || enabledCount < 2}>
                    <HugeiconsIcon icon={RefreshIcon} className={busy ? "animate-spin" : ""} />
                    Sync now
                  </Button>
                  {status?.lastSyncAt ? (
                    <p className="text-muted-foreground text-sm">
                      Last sync {new Date(status.lastSyncAt).toLocaleString()} — {status.lastSyncMessage}
                    </p>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {enabledCount < 2 ? "Enable at least two calendars before syncing." : "No sync has run yet."}
                    </p>
                  )}
                </div>
                <Separator />
                {events.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No events loaded.</p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {events.map((group) => (
                      <EventList key={group.calendarId} title={`${group.name} · ${group.account}`} events={group.events} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <LimitsCard />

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
          </>
        ) : null}
      </main>
    </div>
  );
}

function AccountList({
  accounts,
  onChanged,
  onError,
}: {
  accounts: StatusResponse["accounts"];
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
}) {
  return (
    <ul className="space-y-2">
      {accounts.map((account) => (
        <li key={account.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
          <span className="text-sm">{account.label}</span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  await refreshAccount(account.id);
                  await onChanged();
                } catch (err) {
                  onError(err instanceof Error ? err.message : "Could not refresh calendars");
                }
              }}
            >
              Refresh calendars
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await disconnectAccount(account.id);
                await onChanged();
              }}
            >
              Disconnect
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function AccessGate({ status }: { status: StatusResponse | null }) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <div className="mb-2">
          <IntercalMark className="size-10" />
        </div>
        <CardTitle className="text-xl">Sign in with Cloudflare Access</CardTitle>
        <CardDescription>
          This self-hosted copy does not use an Intercal password. Put the Worker behind a Cloudflare Access application.
          Access then sends the signed-in email in the Cf-Access-Authenticated-User-Email header.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-muted-foreground space-y-2 text-sm">
        <p>No Access identity reached this Worker, so calendar data stays closed.</p>
        <p>
          The deployer must create the Access application and set CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD. Those values
          are not included in this repository.
        </p>
        {status?.accessConfigured ? <p>Access audience and team domain are configured. Open the Access login page for this hostname.</p> : null}
      </CardContent>
    </Card>
  );
}

function PlansPanel({ status }: { status: StatusResponse | null }) {
  const price = status?.paidPlanPriceLabel || "Price not configured";
  const checkout = status?.billingCheckoutUrl;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Free</CardTitle>
          <CardDescription>Hosted plan for a small set of calendars.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="font-heading text-3xl font-semibold tracking-tight">2 / 4</p>
          <p className="text-muted-foreground">accounts / calendars</p>
          <p>Google OAuth and Apple CalDAV.</p>
          <p>Encrypted token storage in the host’s D1 database.</p>
          <Badge variant="secondary">{status?.deploymentMode === "hosted" && status.plan === "free" ? "Current plan" : "Hosted"}</Badge>
        </CardContent>
      </Card>
      <Card className="ring-primary/30">
        <CardHeader>
          <CardTitle className="text-xl">Paid</CardTitle>
          <CardDescription>Hosted plan for more accounts and calendars.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="font-heading text-3xl font-semibold tracking-tight">25 / 50</p>
          <p className="text-muted-foreground">accounts / calendars</p>
          <p>Same sync features as Free, with the higher limits.</p>
          <p className="font-medium">{price}</p>
          {checkout ? (
            <Button asChild>
              <a href={checkout}>Upgrade</a>
            </Button>
          ) : (
            <Button disabled>Upgrade</Button>
          )}
          <p className="text-muted-foreground">
            The owner must set PAID_PLAN_PRICE_LABEL and BILLING_CHECKOUT_URL. No Stripe key or billing ID is included.
          </p>
        </CardContent>
      </Card>
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle className="text-xl">Self-host</CardTitle>
          <CardDescription>Deploy your own Worker. Sign-in is Cloudflare Access, not a hosted plan.</CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-2 text-sm">
          <p>Self-host is not billed by Intercal. Limits are the safety ceiling of 25 accounts and 50 calendars.</p>
          <p>Create a Cloudflare Access self-hosted application for the Worker hostname, add an allow policy, and set CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD from that application.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function LimitsCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Limits</CardTitle>
        <CardDescription>Please read these before you rely on Intercal for a live calendar.</CardDescription>
      </CardHeader>
      <CardContent className="text-muted-foreground space-y-2 text-sm">
        <p>Apple does not offer calendar OAuth for third-party web apps. You must create an app-specific password at appleid.apple.com.</p>
        <p>Apple app-specific passwords and Google refresh tokens are encrypted with TOKEN_ENCRYPTION_KEY and stored in this deployment’s D1 database.</p>
        <p>Sync covers title, time, location, description, and simple recurrence rules in a window of 30 days back and 180 days ahead.</p>
        <p>Each Access identity, or each browser session on a hosted deploy, has its own connected accounts.</p>
      </CardContent>
    </Card>
  );
}

function EventList({ title, events }: { title: string; events: EventGroup["events"] }) {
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
