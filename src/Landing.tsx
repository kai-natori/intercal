import { Button } from "@/components/ui/button";
import { IntercalMark } from "@/components/IntercalMark";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useI18n } from "@/i18n/I18nProvider";
import type { StatusResponse } from "@/lib/api";

const HOURS = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00"];

export function Landing({
  status,
  onOpenApp,
  onOpenPlans,
}: {
  status: StatusResponse | null;
  onOpenApp: () => void;
  onOpenPlans: () => void;
}) {
  const { t } = useI18n();
  const modeReady = status !== null;
  const hosted = status?.deploymentMode === "hosted";
  const primaryCta = !modeReady ? t("openIntercal") : hosted ? t("startFree") : t("continueAccess");
  const secondaryCta = !modeReady ? t("seePlans") : hosted ? t("seePlans") : t("howSignInWorks");

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border/80">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <a href="/" className="flex items-center gap-2.5">
            <IntercalMark className="size-8" />
            <span className="text-base font-medium tracking-tight">Intercal</span>
          </a>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <LanguageSwitcher />
            <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={onOpenPlans}>
              {t("plans")}
            </button>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-3xl px-4 pt-16 pb-12 text-center sm:px-6 sm:pt-24">
          <p className="text-sm text-muted-foreground">{t("heroKicker")}</p>
          <h1 className="mt-4 text-4xl leading-tight font-medium tracking-tight sm:text-5xl">
            {t("heroTitleLine1")}
            <br />
            {t("heroTitleLine2")}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">{t("heroBody")}</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" className="h-10 rounded-lg px-5" onClick={onOpenApp}>
              {primaryCta}
            </Button>
            <button
              type="button"
              className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onClick={() => {
                if (hosted || !modeReady) onOpenPlans();
                else document.getElementById("how-signin")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              {secondaryCta}
            </button>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            {hosted ? t("hostedHeroNote") : t("selfHostHeroNote")}
          </p>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <WeekPreview />
        </section>

        <section className="border-y border-border/80">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-3">
            <FlowStep n="01" title={t("flowConnectTitle")} body={t("flowConnectBody")} />
            <FlowStep n="02" title={t("flowChooseTitle")} body={t("flowChooseBody")} />
            <FlowStep n="03" title={t("flowSyncTitle")} body={t("flowSyncBody")} />
          </div>
        </section>

        <section id="how-signin" className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
          <p className="text-sm text-muted-foreground">{hosted ? t("hostedCloseKicker") : t("selfHostCloseKicker")}</p>
          <h2 className="mt-3 text-3xl font-medium tracking-tight">{hosted ? t("hostedCloseTitle") : t("selfHostCloseTitle")}</h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted-foreground">
            {hosted ? t("hostedCloseBody") : t("selfHostCloseBody")}
          </p>
          <p className="mt-6 text-sm text-muted-foreground">
            {hosted ? `${t("free")}: ${t("freeLimits")} · ${t("paid")}: ${t("paidLimits")}` : `${t("signIn")}: Cloudflare Access · ${t("safetyCeiling")}: ${t("paidLimits")}`}
          </p>
          <div className="mt-8">
            <button
              type="button"
              className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onClick={hosted ? onOpenPlans : onOpenApp}
            >
              {hosted ? t("comparePlans") : primaryCta}
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/80">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2 text-foreground">
            <IntercalMark className="size-6" />
            <span>Intercal</span>
          </div>
          <p>{t("footer")}</p>
        </div>
      </footer>
    </div>
  );
}

function WeekPreview() {
  const { t } = useI18n();
  const days = [
    { key: "mon", label: t("dayMon"), date: "12" },
    { key: "tue", label: t("dayTue"), date: "13" },
    { key: "wed", label: t("dayWed"), date: "14" },
    { key: "thu", label: t("dayThu"), date: "15" },
    { key: "fri", label: t("dayFri"), date: "16" },
  ];
  const events = [
    { day: "mon", start: 0.5, span: 1.5, title: t("eventCritique"), source: "google" as const },
    { day: "tue", start: 2, span: 1, title: t("eventDentist"), source: "apple" as const },
    { day: "wed", start: 6, span: 1.5, title: t("eventClient"), source: "google" as const },
    { day: "thu", start: 9.5, span: 1.5, title: t("eventDinner"), source: "apple" as const },
    { day: "fri", start: 1, span: 1.5, title: t("eventLaunch"), source: "google" as const },
    { day: "mon", start: 2, span: 1, title: t("eventDentist"), source: "apple" as const, copied: true },
    { day: "wed", start: 0.5, span: 1.5, title: t("eventCritique"), source: "google" as const, copied: true },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-col gap-2 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">{t("sampleWeek")}</p>
          <p className="text-xs text-muted-foreground">{t("fictionalEvents")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-sky-200" />
            {t("google")} · {t("studio")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-stone-300" />
            {t("apple")} · {t("personal")}
          </span>
          <span>{t("syncedJustNow")}</span>
        </div>
      </div>

      <div className="hidden overflow-x-auto md:block">
        <div className="min-w-[720px]">
          <div className="grid grid-cols-[56px_repeat(5,minmax(0,1fr))] border-b border-border">
            <div />
            {days.map((day) => (
              <div key={day.key} className="border-l border-border px-2 py-2 text-center">
                <p className="text-xs text-muted-foreground">{day.label}</p>
                <p className="text-sm font-medium">{day.date}</p>
              </div>
            ))}
          </div>
          <div className="relative grid grid-cols-[56px_repeat(5,minmax(0,1fr))]">
            <div>
              {HOURS.map((hour) => (
                <div key={hour} className="h-12 border-b border-border/70 px-2 pt-1 text-[11px] text-muted-foreground">
                  {hour}
                </div>
              ))}
            </div>
            {days.map((day) => (
              <div key={day.key} className="relative border-l border-border">
                {HOURS.map((hour) => (
                  <div key={hour} className="h-12 border-b border-border/70" />
                ))}
                {events
                  .filter((event) => event.day === day.key)
                  .map((event) => (
                    <div
                      key={`${event.day}-${event.title}-${event.start}`}
                      className={`absolute right-1 left-1 overflow-hidden rounded-md px-1.5 py-1 text-[11px] leading-tight ${
                        event.source === "google" ? "bg-sky-100 text-sky-950" : "bg-stone-200 text-stone-800"
                      }`}
                      style={{ top: `${event.start * 48 + 2}px`, height: `${event.span * 48 - 4}px` }}
                    >
                      <p className="truncate font-medium">{event.title}</p>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="divide-y divide-border md:hidden">
        {days.map((day) => {
          const dayEvents = events.filter((event) => event.day === day.key && !event.copied);
          return (
            <div key={day.key} className="px-4 py-3">
              <p className="text-xs text-muted-foreground">
                {day.label} {day.date}
              </p>
              {dayEvents.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">—</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {dayEvents.map((event) => (
                    <li
                      key={`${event.day}-${event.title}-${event.start}`}
                      className={`rounded-md px-2 py-1.5 text-sm ${
                        event.source === "google" ? "bg-sky-100 text-sky-950" : "bg-stone-200 text-stone-800"
                      }`}
                    >
                      {event.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">{t("bothWays")}</p>
    </div>
  );
}

function FlowStep({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div>
      <p className="text-xs tracking-[0.16em] text-muted-foreground">{n}</p>
      <h2 className="mt-3 text-lg font-medium tracking-tight">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}
