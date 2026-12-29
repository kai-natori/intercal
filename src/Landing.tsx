import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IntercalMark } from "@/components/IntercalMark";
import type { StatusResponse } from "@/lib/api";

const SAMPLE_DAYS = [
  { label: "Mon", date: "12" },
  { label: "Tue", date: "13" },
  { label: "Wed", date: "14" },
  { label: "Thu", date: "15" },
  { label: "Fri", date: "16" },
] as const;

const GOOGLE_EVENTS = [
  { day: "Mon", time: "09:30", title: "Design critique" },
  { day: "Wed", time: "15:00", title: "Client call" },
  { day: "Fri", time: "10:00", title: "Launch review" },
];

const APPLE_EVENTS = [
  { day: "Tue", time: "11:00", title: "Dentist" },
  { day: "Thu", time: "18:30", title: "Family dinner" },
];

export function Landing({
  status,
  onOpenApp,
  onOpenPlans,
}: {
  status: StatusResponse | null;
  onOpenApp: () => void;
  onOpenPlans: () => void;
}) {
  const modeReady = status !== null;
  const hosted = status?.deploymentMode === "hosted";
  const primaryCta = !modeReady ? "Open Intercal" : hosted ? "Start free" : "Continue with Cloudflare Access";
  const secondaryCta = !modeReady ? "See plans" : hosted ? "See plans" : "How sign-in works";

  return (
    <div className="landing-wash min-h-svh text-foreground">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="/" className="flex items-center gap-2.5">
            <IntercalMark className="size-9" />
            <span className="font-heading text-lg font-semibold tracking-tight">Intercal</span>
          </a>
          <div className="flex items-center gap-2">
            {modeReady ? (
              <Badge variant="secondary" className="hidden sm:inline-flex">
                {hosted ? "Hosted" : "Self-host"}
              </Badge>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onOpenPlans}>
              Plans
            </Button>
            <Button size="sm" onClick={onOpenApp}>
              {hosted ? "Start free" : "Continue"}
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:py-20">
          <div className="max-w-xl">
            <p className="text-primary mb-4 text-sm font-semibold tracking-[0.16em] uppercase">
              Google Calendar · Apple Calendar
            </p>
            <h1 className="font-heading text-4xl leading-[0.98] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              One week.
              <br />
              Every calendar.
            </h1>
            <p className="text-muted-foreground mt-5 max-w-md text-base leading-relaxed sm:text-lg">
              Connect the Google and Apple accounts you actually use, choose the calendars that matter, and keep events in
              step both ways.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button size="lg" className="h-11 px-5" onClick={onOpenApp}>
                {primaryCta}
                <HugeiconsIcon icon={ArrowRight01Icon} />
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-11 px-5"
                onClick={() => {
                  if (hosted || !modeReady) onOpenPlans();
                  else document.getElementById("how-signin")?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                {secondaryCta}
              </Button>
            </div>
            <p className="text-muted-foreground mt-4 text-sm">
              {hosted
                ? "Hosted Free starts with a browser session. No Access team is required."
                : "This personal copy signs in with Cloudflare Access. There is no Intercal password."}
            </p>
          </div>

          <CalendarPreview />
        </section>

        <section className="border-y border-border/70 bg-card/70">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-3 md:gap-10">
            <FlowStep
              n="01"
              title="Connect accounts"
              body="Add more than one Google account and more than one Apple account. Each one can bring several calendars."
            />
            <FlowStep
              n="02"
              title="Choose calendars"
              body="Turn on only the calendars that should share events. Work, personal, and a partner’s calendar can sit in one set."
            />
            <FlowStep
              n="03"
              title="Sync both ways"
              body="The newest version of each event is copied onto every enabled calendar, so the week stays the same everywhere."
            />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-primary text-sm font-semibold tracking-[0.16em] uppercase">A sample week</p>
            <h2 className="font-heading mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Google on one side. Apple on the other. One shared day.
            </h2>
            <p className="text-muted-foreground mt-4 text-base leading-relaxed">
              The preview uses fictional events only. After a sync, Design critique, Dentist, and Family dinner appear on
              every calendar you enabled.
            </p>
          </div>
          <div className="mt-10 grid gap-4 lg:grid-cols-2">
            <SourceCard
              source="Google"
              account="Studio"
              tone="google"
              events={[
                { time: "Mon 09:30", title: "Design critique" },
                { time: "Wed 15:00", title: "Client call" },
                { time: "Fri 10:00", title: "Launch review" },
              ]}
            />
            <SourceCard
              source="Apple"
              account="Personal"
              tone="apple"
              events={[
                { time: "Tue 11:00", title: "Dentist" },
                { time: "Thu 18:30", title: "Family dinner" },
              ]}
            />
          </div>
          <div className="mt-4 rounded-3xl bg-primary px-5 py-5 text-primary-foreground sm:px-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-primary-foreground/80">After sync</p>
                <p className="font-heading text-xl font-semibold">Both calendars show the same five events.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {["Design critique", "Dentist", "Client call", "Family dinner", "Launch review"].map((title) => (
                  <span
                    key={title}
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-sm"
                  >
                    <HugeiconsIcon icon={Tick02Icon} className="size-3.5" />
                    {title}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="how-signin" className="border-t border-border/70 bg-card/60">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <p className="text-primary text-sm font-semibold tracking-[0.16em] uppercase">
                {hosted ? "Hosted plans" : "Personal self-host"}
              </p>
              <h2 className="font-heading mt-3 text-3xl font-semibold tracking-tight">
                {hosted ? "Start free. Grow when the week gets crowded." : "Your Worker. Your Access login."}
              </h2>
              <p className="text-muted-foreground mt-4 max-w-xl text-base leading-relaxed">
                {hosted
                  ? "Free covers a small set of accounts and calendars. Paid raises those limits. The price stays unset until the owner configures checkout."
                  : "You deploy this copy on your Cloudflare account. Sign-in is Cloudflare Access, not a hosted plan and not an Intercal password."}
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Button size="lg" className="h-11 px-5" onClick={onOpenApp}>
                  {primaryCta}
                </Button>
                <Button size="lg" variant="outline" className="h-11 px-5" onClick={onOpenPlans}>
                  {hosted ? "Compare plans" : "See limits"}
                </Button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {hosted ? (
                <>
                  <LimitTile label="Free" value="2 accounts · 4 calendars" />
                  <LimitTile label="Paid" value="25 accounts · 50 calendars" />
                </>
              ) : (
                <>
                  <LimitTile label="Sign-in" value="Cloudflare Access" />
                  <LimitTile label="Safety ceiling" value="25 accounts · 50 calendars" />
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70">
        <div className="text-muted-foreground mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2 text-foreground">
            <IntercalMark className="size-6" />
            <span className="font-medium">Intercal</span>
          </div>
          <p>Google Calendar and Apple Calendar, kept in step.</p>
        </div>
      </footer>
    </div>
  );
}

function CalendarPreview() {
  return (
    <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
      <div className="overflow-hidden rounded-[1.75rem] bg-card shadow-[0_24px_80px_-32px_oklch(0.4_0.12_263_/_0.45)] ring-1 ring-foreground/10">
        <div className="flex items-center justify-between gap-3 border-b border-border/80 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <IntercalMark className="size-7" />
            <div>
              <p className="text-sm font-semibold">Sample week</p>
              <p className="text-muted-foreground text-xs">Fictional events</p>
            </div>
          </div>
          <Badge>Synced just now</Badge>
        </div>

        <div className="grid grid-cols-5 gap-px bg-border/70">
          {SAMPLE_DAYS.map((day) => (
            <div key={day.label} className="bg-muted/60 px-1 py-2 text-center sm:px-2">
              <p className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase sm:text-[11px]">{day.label}</p>
              <p className="text-sm font-semibold">{day.date}</p>
              <span
                className={`mx-auto mt-1 block size-1.5 rounded-full ${
                  day.label === "Tue" || day.label === "Thu" ? "bg-slate-800" : "bg-primary"
                }`}
              />
            </div>
          ))}
        </div>

        <div className="grid items-stretch gap-3 p-3 sm:grid-cols-2 sm:p-4">
          <PreviewCalendar
            source="Google"
            account="Studio"
            tone="google"
            events={GOOGLE_EVENTS}
          />
          <PreviewCalendar
            source="Apple"
            account="Personal"
            tone="apple"
            events={APPLE_EVENTS}
          />
        </div>

        <div className="border-t border-border/80 bg-primary/6 px-4 py-3 sm:px-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium">Both calendars now share the same five events.</p>
            <p className="text-muted-foreground text-xs">Google ↔ Apple · both ways</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PreviewCalendar({
  source,
  account,
  tone,
  events,
}: {
  source: string;
  account: string;
  tone: "google" | "apple";
  events: { day: string; time: string; title: string }[];
}) {
  return (
    <div className="flex h-full flex-col rounded-2xl bg-muted/50 p-3 ring-1 ring-foreground/5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{source}</p>
          <p className="text-muted-foreground text-xs">{account}</p>
        </div>
        <span className={`size-2.5 rounded-full ${tone === "google" ? "bg-primary" : "bg-slate-800"}`} />
      </div>
      <ul className="flex flex-1 flex-col gap-2">
        {events.map((event) => (
          <li
            key={event.title}
            className={`rounded-xl px-3 py-2 text-white ${tone === "google" ? "bg-primary" : "bg-slate-800"}`}
          >
            <p className="text-[11px] text-white/75">
              {event.day} · {event.time}
            </p>
            <p className="text-sm leading-snug font-medium">{event.title}</p>
          </li>
        ))}
        <li className="mt-auto rounded-xl border border-dashed border-border bg-card/80 px-3 py-2">
          <p className="text-muted-foreground text-[11px]">Copied from {tone === "google" ? "Apple" : "Google"}</p>
          <p className="text-sm font-medium">
            {tone === "google" ? "Dentist · Family dinner" : "Design critique · Client call · Launch review"}
          </p>
        </li>
      </ul>
    </div>
  );
}

function FlowStep({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div>
      <p className="text-primary font-heading text-sm font-semibold tracking-[0.18em]">{n}</p>
      <h2 className="font-heading mt-3 text-xl font-semibold tracking-tight">{title}</h2>
      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{body}</p>
    </div>
  );
}

function SourceCard({
  source,
  account,
  tone,
  events,
}: {
  source: string;
  account: string;
  tone: "google" | "apple";
  events: { time: string; title: string }[];
}) {
  return (
    <div className="rounded-3xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">{source}</p>
          <p className="text-muted-foreground text-xs">{account}</p>
        </div>
        <span className={`size-2.5 rounded-full ${tone === "google" ? "bg-primary" : "bg-slate-800"}`} />
      </div>
      <ul className="space-y-2">
        {events.map((event) => (
          <li key={event.title} className="flex items-center justify-between gap-3 rounded-2xl bg-muted/70 px-3 py-2">
            <span className="text-sm font-medium">{event.title}</span>
            <span className="text-muted-foreground text-xs">{event.time}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LimitTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-3xl bg-background px-5 py-4 ring-1 ring-foreground/10">
      <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{label}</p>
      <p className="font-heading mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}
