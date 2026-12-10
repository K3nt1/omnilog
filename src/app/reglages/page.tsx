import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { PrivacySettings } from "@/components/friends/PrivacySettings";
import { AppearanceSettings } from "@/components/theme/AppearanceSettings";
import { GeneralSettings } from "@/components/settings/GeneralSettings";
import { NotificationsCard } from "@/components/settings/NotificationsCard";
import { NewsSettings } from "@/components/settings/NewsSettings";
import { RemindersEditor } from "@/components/settings/RemindersEditor";
import { SortSettings } from "@/components/settings/SortSettings";
import { getPrivacy } from "@/lib/friends";
import { getNewsKinds } from "@/lib/news";
import { listReminders } from "@/lib/reminders";
import { getSettings, REGIONS } from "@/lib/settings";
import { APP_VERSION } from "@/lib/version";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Réglages" };

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl bg-white/5 p-4 ring-1 ring-white/10 sm:p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Réglages : app et notifications, rappels, nouveautés, partage avec les amis, tri, fuseau horaire et pays. */
export default async function SettingsPage() {
  const { id: userId } = await requirePageUser();
  const { env } = getCloudflareContext();
  const [settings, reminders, newsKinds, privacy] = await Promise.all([
    getSettings(env.DB, userId),
    listReminders(env.DB, userId),
    getNewsKinds(env.DB, userId),
    getPrivacy(env.DB, userId),
  ]);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold">Réglages</h1>
      <Card title="App et notifications">
        <NotificationsCard />
      </Card>
      <Card title="Rappels">
        <RemindersEditor reminders={reminders} />
      </Card>
      <Card title="Nouveautés">
        <NewsSettings key={newsKinds} mask={newsKinds} region={settings.watchRegion} />
      </Card>
      <Card title="Apparence">
        <AppearanceSettings />
      </Card>
      <Card title="Partage avec mes amis">
        <PrivacySettings initial={privacy} />
      </Card>
      <Card title="Tri par défaut">
        <SortSettings defaultSorts={settings.defaultSorts} />
      </Card>
      <Card title="Général">
        <GeneralSettings key={`${settings.timezone}-${settings.timezoneAuto}-${settings.watchRegion}-${settings.searchAdult}`} settings={settings} regions={REGIONS} />
      </Card>
      <Card title="À propos">
        <p className="text-sm">
          Omnilog <strong>v{APP_VERSION}</strong> ·{" "}
          <a href="https://github.com/K3nt1/omnilog/blob/main/CHANGELOG.md" target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">
            Nouveautés de chaque version ↗
          </a>
        </p>
        <p className="mt-2 text-sm">
          Une idée, quelque chose qui ne marche pas ?{" "}
          <Link href="/idees" className="text-sky-300 hover:underline">
            Idées et réclamations
          </Link>
        </p>
      </Card>
    </main>
  );
}
