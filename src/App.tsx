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
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link01Icon, RefreshIcon, Shield01Icon } from "@hugeicons/core-free-icons";
import { useI18n } from "@/i18n/I18nProvider";
import { translateError, translateSyncMessage } from "@/i18n/errors";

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

function formatWhen(value: string, allDay: boolean, locale: string) {
  if (allDay) return value.slice(0, 10);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(locale);
}

export default function App() {
  const { t, locale } = useI18n();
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
    if (google === "connected") return t("googleConnected");
    if (google === "denied") return t("googleDenied");
    if (google === "error" || google === "invalid" || google === "session") return t("googleFailed");
    return null;
  }, [t]);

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
    refresh().catch((err: unknown) =>
      setError(translateError(locale, err instanceof Error ? err.message : t("couldNotLoadStatus"))),
    );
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
      setError(translateError(locale, err instanceof Error ? err.message : t("couldNotConnectApple")));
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
      setError(translateError(locale, err instanceof Error ? err.message : t("syncFailed")));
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
      <header className="border-b border-border/80">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <button type="button" className="flex items-center gap-2.5 text-left" onClick={() => go("landing")}>
            <IntercalMark className="size-8" />
            <div>
              <p className="text-base font-medium tracking-tight">Intercal</p>
              <p className="text-sm text-muted-foreground">{t("appTagline")}</p>
            </div>
          </button>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <LanguageSwitcher />
            <Badge variant="secondary" className="whitespace-nowrap">
              {status?.deploymentMode === "hosted" ? t("hosted") : t("selfHost")}
            </Badge>
            <Button variant="outline" size="sm" onClick={() => go("landing")}>
              {t("home")}
            </Button>
            <Button variant={view === "sync" ? "default" : "outline"} size="sm" onClick={() => go("sync")}>
              {t("sync")}
            </Button>
            <Button variant={view === "plans" ? "default" : "outline"} size="sm" onClick={() => go("plans")}>
              {t("plans")}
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
            <AlertTitle>{t("somethingWrong")}</AlertTitle>
            <AlertDescription>{translateError(locale, error)}</AlertDescription>
          </Alert>
        ) : null}

        {status && status.missing.length > 0 ? (
          <Alert>
            <HugeiconsIcon icon={Shield01Icon} />
            <AlertTitle>{t("needsConfig")}</AlertTitle>
            <AlertDescription>{t("needsConfigBody", { vars: status.missing.join(", ") })}</AlertDescription>
          </Alert>
        ) : null}

        {view === "plans" ? <PlansPanel status={status} /> : null}

        {view === "sync" && needsAccess ? <AccessGate status={status} /> : null}

        {view === "sync" && !needsAccess ? (
          <>
            {status?.deploymentMode === "selfhost" && status.accessEmail ? (
              <p className="text-sm text-muted-foreground">{t("signedInAccess", { email: status.accessEmail })}</p>
            ) : null}

            <section className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>{t("googleAccounts")}</CardTitle>
                  <CardDescription>{t("googleAccountsBody")}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {status?.accounts.filter((account) => account.provider === "google").length ? (
                    <AccountList
                      accounts={status.accounts.filter((account) => account.provider === "google")}
                      onChanged={refresh}
                      onError={(message) => setError(translateError(locale, message))}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">{t("noGoogle")}</p>
                  )}
                  {status?.googleConfigured ? (
                    <Button asChild>
                      <a href="/api/auth/google">{t("addGoogle")}</a>
                    </Button>
                  ) : (
                    <Button disabled>{t("addGoogle")}</Button>
                  )}
                  {!status?.googleConfigured ? <p className="text-sm text-muted-foreground">{t("googleSetup")}</p> : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t("appleAccounts")}</CardTitle>
                  <CardDescription>{t("appleAccountsBody")}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {status?.accounts.filter((account) => account.provider === "apple").length ? (
                    <AccountList
                      accounts={status.accounts.filter((account) => account.provider === "apple")}
                      onChanged={refresh}
                      onError={(message) => setError(translateError(locale, message))}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">{t("noApple")}</p>
                  )}
                  <form className="flex flex-col gap-3" onSubmit={onAppleConnect}>
                    <div className="grid gap-1.5">
                      <Label htmlFor="apple-id">{t("appleId")}</Label>
                      <Input id="apple-id" type="email" value={appleId} onChange={(event) => setAppleId(event.target.value)} required />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="apple-password">{t("applePassword")}</Label>
                      <Input
                        id="apple-password"
                        type="password"
                        value={applePassword}
                        onChange={(event) => setApplePassword(event.target.value)}
                        required
                      />
                    </div>
                    <Button type="submit" disabled={busy || !status?.encryptionConfigured}>
                      {t("addApple")}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </section>

            <Card>
              <CardHeader>
                <CardTitle>{t("calendarsInSync")}</CardTitle>
                <CardDescription>
                  {status
                    ? t("calendarsInSyncBody", {
                        mode: status.deploymentMode === "hosted" ? status.plan : t("selfHost"),
                        calendars: status.limits.calendars,
                        accounts: status.limits.accounts,
                      })
                    : t("calendarsInSyncBody", { mode: "", calendars: "", accounts: "" })}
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
                        <p className="text-sm text-muted-foreground">{t("noCalendars")}</p>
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
                                  setError(translateError(locale, err instanceof Error ? err.message : t("couldNotUpdateCalendar")));
                                }
                              }}
                            />
                          </label>
                        ))
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">{t("connectToChoose")}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t("syncTitle")}</CardTitle>
                <CardDescription>{t("syncBody")}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={onSync} disabled={busy || enabledCount < 2}>
                    <HugeiconsIcon icon={RefreshIcon} className={busy ? "animate-spin" : ""} />
                    {t("syncNow")}
                  </Button>
                  {status?.lastSyncAt ? (
                    <p className="text-sm text-muted-foreground">
                      {t("lastSync", {
                        when: new Date(status.lastSyncAt).toLocaleString(locale),
                        message: status.lastSyncMessage ? translateSyncMessage(locale, status.lastSyncMessage) : "",
                      })}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">{enabledCount < 2 ? t("enableTwo") : t("noSyncYet")}</p>
                  )}
                </div>
                <Separator />
                {events.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("noEvents")}</p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {events.map((group) => (
                      <EventList key={group.calendarId} title={`${group.name} · ${group.account}`} events={group.events} locale={locale} empty={t("noEvents")} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <LimitsCard />

            {status?.logs?.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>{t("recentActivity")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {status.logs.map((log) => (
                    <p key={`${log.created_at}-${log.message}`}>
                      <span className="text-muted-foreground">{new Date(log.created_at).toLocaleString(locale)}</span> —{" "}
                      {translateSyncMessage(locale, log.message)}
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
  const { t } = useI18n();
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
                  onError(err instanceof Error ? err.message : t("couldNotRefresh"));
                }
              }}
            >
              {t("refreshCalendars")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await disconnectAccount(account.id);
                await onChanged();
              }}
            >
              {t("disconnect")}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function AccessGate({ status }: { status: StatusResponse | null }) {
  const { t } = useI18n();
  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <div className="mb-2">
          <IntercalMark className="size-10" />
        </div>
        <CardTitle className="text-xl">{t("accessTitle")}</CardTitle>
        <CardDescription>{t("accessBody")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">
        <p>{t("accessClosed")}</p>
        <p>{t("accessSetup")}</p>
        {status?.accessConfigured ? <p>{t("accessReady")}</p> : null}
      </CardContent>
    </Card>
  );
}

function PlansPanel({ status }: { status: StatusResponse | null }) {
  const { t } = useI18n();
  const price = status?.paidPlanPriceLabel || t("priceUnset");
  const checkout = status?.billingCheckoutUrl;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{t("free")}</CardTitle>
          <CardDescription>{t("freePlanBody")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-3xl font-medium tracking-tight">2 / 4</p>
          <p className="text-muted-foreground">{t("accountsCalendars")}</p>
          <p>{t("googleOauthApple")}</p>
          <p>{t("encryptedTokens")}</p>
          <Badge variant="secondary">{status?.deploymentMode === "hosted" && status.plan === "free" ? t("currentPlan") : t("hosted")}</Badge>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{t("paid")}</CardTitle>
          <CardDescription>{t("paidPlanBody")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-3xl font-medium tracking-tight">25 / 50</p>
          <p className="text-muted-foreground">{t("accountsCalendars")}</p>
          <p>{t("paidSameFeatures")}</p>
          <p className="font-medium">{price}</p>
          {checkout ? (
            <Button asChild>
              <a href={checkout}>{t("upgrade")}</a>
            </Button>
          ) : (
            <Button disabled>{t("upgrade")}</Button>
          )}
          <p className="text-muted-foreground">{t("billingSetup")}</p>
        </CardContent>
      </Card>
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle className="text-xl">{t("selfHost")}</CardTitle>
          <CardDescription>{t("selfHostPlanBody")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>{t("selfHostLimits")}</p>
          <p>{t("selfHostAccessSetup")}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function LimitsCard() {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("limits")}</CardTitle>
        <CardDescription>{t("limitsBody")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">
        <p>{t("limitApple")}</p>
        <p>{t("limitEncrypt")}</p>
        <p>{t("limitSync")}</p>
        <p>{t("limitIdentity")}</p>
      </CardContent>
    </Card>
  );
}

function EventList({
  title,
  events,
  locale,
  empty,
}: {
  title: string;
  events: EventGroup["events"];
  locale: string;
  empty: string;
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {events.map((event) => (
            <li key={event.uid} className="rounded-lg border px-3 py-2">
              <p className="text-sm font-medium">{event.title}</p>
              <p className="text-xs text-muted-foreground">
                {formatWhen(event.start, event.allDay, locale)}
                {event.location ? ` · ${event.location}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
