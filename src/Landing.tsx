import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { StatusResponse } from "@/lib/api";
import { CalendarDays } from "lucide-react";

export function Landing({
  status,
  onOpenApp,
  onOpenPlans,
}: {
  status: StatusResponse | null;
  onOpenApp: () => void;
  onOpenPlans: () => void;
}) {
  const hosted = status?.deploymentMode === "hosted";

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="size-5" />
            <div>
              <p className="font-heading text-lg font-medium">Intercal</p>
              <p className="text-muted-foreground text-sm">Google Calendar and Apple Calendar sync</p>
            </div>
          </div>
          <Badge variant="secondary">{hosted ? "Hosted" : "Self-host"}</Badge>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10">
        <section className="grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-center">
          <div className="space-y-4">
            <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">
              Keep Google and Apple calendars in step.
            </h1>
            <p className="text-muted-foreground max-w-xl text-base">
              Connect several accounts, choose which calendars sync, and copy events both ways. This page is the public
              entry. The sync dashboard opens after the login path for this deployment.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={onOpenApp}>{hosted ? "Start free" : "Continue with Cloudflare Access"}</Button>
              <Button variant="outline" onClick={onOpenPlans}>
                {hosted ? "See plans" : "How this deploy signs in"}
              </Button>
            </div>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{hosted ? "Hosted login" : "Personal self-host login"}</CardTitle>
              <CardDescription>
                {hosted
                  ? "Hosted free and paid use a browser session. This mode does not require the deployer’s Cloudflare Access team."
                  : "This personal copy uses Cloudflare Access. There is no Intercal password form."}
              </CardDescription>
            </CardHeader>
            <CardContent className="text-muted-foreground space-y-2 text-sm">
              {hosted ? (
                <>
                  <p>Open the dashboard to start on the Free plan.</p>
                  <p>Upgrade stays unavailable until the owner sets a checkout URL and price label.</p>
                </>
              ) : (
                <>
                  <p>Access sends the signed-in email after the deployer puts this Worker behind an Access application.</p>
                  <p>CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD stay empty until that application exists.</p>
                </>
              )}
            </CardContent>
          </Card>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Many calendars</CardTitle>
              <CardDescription>Add more than one Google account and more than one Apple account.</CardDescription>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">
              Each account can expose several calendars. You choose which ones participate in sync.
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Google and Apple</CardTitle>
              <CardDescription>Google uses OAuth. Apple uses iCloud CalDAV and an app-specific password.</CardDescription>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">
              Apple has no public calendar OAuth for third-party web apps.
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{hosted ? "Free and Paid" : "Your own Worker"}</CardTitle>
              <CardDescription>
                {hosted ? "Hosted plans share one codebase with self-host." : "You deploy this copy on your Cloudflare account."}
              </CardDescription>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">
              {hosted
                ? "Free includes 2 accounts and 4 calendars. Paid includes 25 accounts and 50 calendars. The price is not set in this repository."
                : "Self-host is not billed here. Sign-in is Cloudflare Access, not a hosted plan."}
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}
