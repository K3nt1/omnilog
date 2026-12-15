import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PageHero, ReseauPage } from "@/components/ambiance/Reseau";
import { SectionCard } from "@/components/SectionCard";
import type { Metadata } from "next";
import Link from "next/link";
import { PrivacySettings } from "@/components/friends/PrivacySettings";
import { AppearanceSettings } from "@/components/theme/AppearanceSettings";
import { AppIconSettings } from "@/components/settings/AppIconSettings";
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

/** Réglages : app et notifications, rappels, nouveautés, partage avec les amis, tri, fuseau horaire et pays. */
export default async function SettingsPage() {
  const { id: userId, appIcon } = await requirePageUser();
  const { env } = getCloudflareContext();
  const [settings, reminders, newsKinds, privacy] = await Promise.all([
    getSettings(env.DB, userId),
    listReminders(env.DB, userId),
    getNewsKinds(env.DB, userId),
    getPrivacy(env.DB, userId),
  ]);
  return (
    <ReseauPage width="max-w-5xl">
      <PageHero title="Réglages">L&apos;app, les notifications, ce que tu partages avec tes amis et l&apos;apparence de chaque page.</PageHero>
      <div className="monter grid grid-cols-1 items-start gap-4 lg:grid-cols-2" style={{ animationDelay: "0.1s" }}>
      <SectionCard title="App et notifications">
        <NotificationsCard />
      </SectionCard>
      <SectionCard title="Rappels">
        <RemindersEditor reminders={reminders} />
      </SectionCard>
      <SectionCard title="Nouveautés">
        <NewsSettings key={newsKinds} mask={newsKinds} region={settings.watchRegion} />
      </SectionCard>
      <SectionCard title="Apparence">
        <AppearanceSettings />
      </SectionCard>
      <SectionCard title="Icône de l'app">
        <AppIconSettings initial={appIcon} />
      </SectionCard>
      <SectionCard title="Partage avec mes amis">
        <PrivacySettings initial={privacy} />
      </SectionCard>
      <SectionCard title="Tri par défaut">
        <SortSettings defaultSorts={settings.defaultSorts} />
      </SectionCard>
      <SectionCard title="Général">
        <GeneralSettings key={`${settings.timezone}-${settings.timezoneAuto}-${settings.watchRegion}-${settings.searchAdult}`} settings={settings} regions={REGIONS} />
      </SectionCard>
      <SectionCard title="À propos">
        <p className="text-sm">
          Omnilog <strong>v{APP_VERSION}</strong> ·{" "}
          <Link href="/nouveautes" className="text-sky-300 hover:underline">
            Nouveautés de chaque version
          </Link>
        </p>
        <p className="mt-2 text-sm">
          Une idée, quelque chose qui ne marche pas ?{" "}
          <Link href="/idees" className="text-sky-300 hover:underline">
            Idées et réclamations
          </Link>
        </p>
        <p className="mt-3">
          {/* Relance la visite guidée des nouveaux comptes, sur Aujourd'hui. */}
          <Link href="/?visite=1" className="inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
            Revoir la visite
          </Link>
        </p>
      </SectionCard>
      </div>
    </ReseauPage>
  );
}
