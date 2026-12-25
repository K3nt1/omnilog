import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { Ephemeride } from "@/components/ambiance/Papier";
import { TYPE_COLORS } from "@/components/calendar/links";
import { FocusBanner } from "@/components/FocusBanner";
import { NewsList } from "@/components/NewsList";
import { MediaCard } from "@/components/MediaCard";
import { TodayReminders } from "@/components/TodayReminders";
import { getFocusOverview } from "@/lib/browse";
import { listNews } from "@/lib/news";
import { getToday } from "@/lib/today";
import { requirePageUser } from "@/lib/auth";
import { MEDIA_TYPES } from "@/lib/types";
import { GuidedTour } from "@/components/tour/GuidedTour";

// Page d'accueil : on arrive directement sur Aujourd'hui (l'ancienne adresse /aujourdhui y redirige).
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Aujourd'hui" };

/** « mardi 3 novembre » / « Aujourd'hui » / « Demain » pour un jour AAAA-MM-JJ. */
function dayTitle(day: string, today: string): string {
  if (day === today) return "Aujourd'hui";
  const d = new Date(`${day}T12:00:00Z`);
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  if (day === tomorrow) return "Demain";
  if (day < today) return "Hier";
  const label = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Aujourd'hui : ouverte en touchant une notification. La quête du jour (tes focus, avec leur action rapide),
 * les rappels du jour à cocher, les nouveautés et les sorties de la semaine pour ce que tu suis.
 */
export default async function TodayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id: userId, username, tourSeen } = await requirePageUser();
  // Visite guidée : nouveau compte, ou « Revoir la visite » (Réglages → /?visite=1).
  const replay = (await searchParams).visite === "1";
  const { env } = getCloudflareContext();
  const [today, focus, news] = await Promise.all([getToday(env.DB, userId), getFocusOverview(env.DB, userId), listNews(env.DB, userId, { limit: 40 })]);
  const heading = new Date(`${today.date}T12:00:00Z`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const days = [...new Set(today.releases.map((r) => r.day))];
  // La semaine en cours (lundi → dimanche), avec les types qui sortent chaque jour.
  const base = Date.parse(`${today.date}T12:00:00Z`);
  const monday = base - ((new Date(base).getUTCDay() + 6) % 7) * 86400_000;
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday + i * 86400_000).toISOString().slice(0, 10);
    const types = MEDIA_TYPES.filter((t) => today.releases.some((r) => r.day === day && r.card.type === t));
    const d = new Date(`${day}T12:00:00Z`);
    return {
      day,
      types,
      short: d.toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" }).replace(".", ""),
      label: d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
    };
  });
  const releasesToday = today.releases.filter((r) => r.day === today.date).length;
  const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  const summary = [
    releasesToday > 0 ? plural(releasesToday, "sortie aujourd'hui", "sorties aujourd'hui") : "Pas de sortie aujourd'hui",
    today.reminders.length > 0 ? plural(today.reminders.length, "rappel", "rappels") : null,
    news.filter((n) => !n.seen).length > 0 ? plural(news.filter((n) => !n.seen).length, "nouveauté", "nouveautés") : null,
  ]
    .filter(Boolean)
    .join(" · ")
    .concat(".");

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-4 py-8">
      <section className="flex flex-wrap items-center gap-8">
        <Ephemeride day={today.date} />
        <div className="monter min-w-0 flex-1 basis-80">
          <p className="text-sm uppercase tracking-[0.12em] text-accent">Aujourd&apos;hui · {heading}</p>
          <h1 className="mt-1.5 font-display text-4xl font-semibold leading-tight sm:text-5xl">
            {username ? <>Bonne journée, {username}.</> : <>Bonne journée.</>}
          </h1>
          <p className="mt-3 max-w-xl text-base text-white/70">{summary}</p>
          <nav aria-label="Cette semaine" className="mt-5 flex max-w-xl gap-1.5">
            {week.map((w) => (
              <Link
                key={w.day}
                href={`/calendrier?mois=${w.day.slice(0, 7)}&jour=${w.day}`}
                aria-label={`${w.label} : ${w.types.length > 0 ? "des sorties" : "rien de prévu"}`}
                className={`flex flex-1 flex-col items-center gap-1 rounded-[10px] py-2 ${
                  w.day === today.date ? "jour-pulse bg-accent text-[#fff]" : "border border-white/10 bg-neutral-900 hover:border-white/30"
                }`}
              >
                <span className={`text-[11px] font-semibold uppercase ${w.day === today.date ? "" : "text-white/60"}`}>{w.short}</span>
                <span className="font-display text-xl font-semibold">{Number(w.day.slice(8))}</span>
                <span aria-hidden="true" className="flex h-1.5 gap-0.5">
                  {w.types.map((t) => (
                    <i key={t} className={`h-1.5 w-1.5 rounded-full ${w.day === today.date ? "bg-[#fff]" : TYPE_COLORS[t]}`} />
                  ))}
                </span>
              </Link>
            ))}
          </nav>
        </div>
      </section>

      <FocusBanner overview={focus} />

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold">Rappels du&nbsp;jour</h2>
          <Link href="/reglages" className="shrink-0 whitespace-nowrap text-sm text-white/60 hover:text-white">
            Gérer les rappels&nbsp;→
          </Link>
        </div>
        <TodayReminders reminders={today.reminders} date={today.date} />
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold">Nouveautés</h2>
          <Link href="/reglages" className="text-sm text-white/60 hover:text-white">
            Choisir les nouveautés →
          </Link>
        </div>
        <NewsList key={news.map((n) => `${n.id}${n.seen ? "v" : ""}`).join(",")} items={news} />
      </section>

      <section>
        <h2 className="mb-3 font-display text-2xl font-semibold">Sorties de la semaine</h2>
        {days.length === 0 ? (
          <p className="text-sm text-white/50">
            Rien d&apos;annoncé cette semaine pour ce que tu suis. Les dates se mettent à jour toutes les heures pour les œuvres en
            diffusion de ta bibliothèque.
          </p>
        ) : (
          <div className="space-y-6">
            {days.map((day) => (
              <div key={day}>
                <h3 className="mb-2 text-sm font-medium text-white/70">{dayTitle(day, today.date)}</h3>
                <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                  {today.releases
                    .filter((r) => r.day === day)
                    .map(({ card }) => (
                      <li key={card.entryId}>
                        <MediaCard card={card} showType />
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
          {(!tourSeen || replay) && <GuidedTour username={username ?? ""} replay={replay} />}
    </main>
  );
}
