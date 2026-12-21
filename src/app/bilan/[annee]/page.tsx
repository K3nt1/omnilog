import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { BilanExport } from "@/components/bilan/BilanExport";
import { MonthChart } from "@/components/bilan/MonthChart";
import { getBilan, bilanYears } from "@/lib/bilan";
import {
  AGAIN_LABEL,
  bilanOpen,
  hoursLabel,
  mainFigure,
  MONTHS_FR,
  shortDay,
  WEEKDAYS_FR,
  type BilanStreak,
  type BilanType,
  type BilanWork,
} from "@/lib/bilan-shared";
import { starsLabel, TYPE_LABELS } from "@/lib/labels";
import { localNow } from "@/lib/local-time";
import { getSettings } from "@/lib/settings";
import { TYPE_TEXT } from "@/components/calendar/links";
import { requirePageUser } from "@/lib/auth";
import { ReveillonPage } from "@/components/ambiance/Reveillon";
import { FriendBlocked } from "@/components/friends/FriendBlocked";
import { friendView } from "@/lib/friend-view";
import { profileHref } from "@/lib/friends-shared";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ annee: string }> }): Promise<Metadata> {
  return { title: `Bilan ${(await params).annee}` };
}

/** Panneau du Bilan : fond à peine éclairé, liseré crème. */
const PANEL = "rounded-2xl border border-white/[0.12] bg-white/[0.04] p-5";

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const streakLabel = (s: BilanStreak) =>
  s.days === 0 ? "—" : s.days === 1 ? "1 jour" : `${s.days} jours${s.from && s.to ? ` (${shortDay(s.from)} → ${shortDay(s.to)})` : ""}`;

function Poster({ work, className = "w-16" }: { work: BilanWork; className?: string }) {
  return (
    <Link href={work.href} title={work.title} className={`block aspect-[2/3] shrink-0 overflow-hidden rounded-md bg-white/10 ${className}`}>
      {work.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={work.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full items-center justify-center p-1 text-center text-[10px] text-white/60">{work.title}</span>
      )}
    </Link>
  );
}

function WorkLine({ label, work, extra }: { label: string; work: BilanWork | null; extra?: string }) {
  if (!work) return null;
  return (
    <div className="flex items-center gap-2 text-sm">
      <Poster work={work} className="w-8" />
      <div className="min-w-0">
        <p className="text-xs text-white/50">{label}</p>
        <p className="truncate">
          <Link href={work.href} className="hover:underline">
            {work.title}
          </Link>
          {extra && <span className="text-white/50"> · {extra}</span>}
        </p>
      </div>
    </div>
  );
}

function TypeCard({ t, showRatings }: { t: BilanType; showRatings: boolean }) {
  const figure = mainFigure(t);
  const best = t.top[0] ?? null;
  return (
    <section className={`min-w-0 space-y-3 ${PANEL}`}>
      <h3 className={`text-xs font-semibold uppercase tracking-[0.12em] ${TYPE_TEXT[t.type]}`}>{TYPE_LABELS[t.type]}</h3>
      <div>
        <p className="font-display text-4xl leading-none text-accent">{figure.value}</p>
        <p className="mt-1.5 text-sm text-white/60">
          {figure.label} · {t.works} œuvre{t.works > 1 ? "s" : ""}
          {t.completed > 0 && ` · ${t.completed} terminée${t.completed > 1 ? "s" : ""}`}
        </p>
        {t.missingDurations > 0 && <p className="text-xs text-white/40">{t.missingDurations} sans durée connue, non comptés dans les heures</p>}
      </div>
      {showRatings && (
        <>
          <WorkLine label="Meilleure note" work={best} extra={best?.rating ? `★ ${starsLabel(best.rating)}` : undefined} />
          <WorkLine label="Pire note" work={t.worst} extra={t.worst?.rating ? `★ ${starsLabel(t.worst.rating)}` : undefined} />
        </>
      )}
      <WorkLine label="Première activité" work={t.first?.work ?? null} extra={t.first ? shortDay(t.first.day) : undefined} />
      <WorkLine label="Dernière activité" work={t.last?.work ?? null} extra={t.last ? shortDay(t.last.day) : undefined} />
      <p className="text-sm">
        <span className="text-white/50">Plus longue série : </span>
        {streakLabel(t.streak)}
      </p>
      {t.again.activities > 0 && (
        <p className="text-sm">
          <span className="text-white/50">{capitalize(AGAIN_LABEL[t.type])} : </span>
          {t.again.works.map((w) => w.title).join(", ")}
          <span className="text-white/50"> ({t.again.activities} fois)</span>
        </p>
      )}
    </section>
  );
}

/**
 * Bilan d'une année : top par type, chiffres par type, records, graphique des mois et export en image.
 * ?de=pseudo : le bilan d'un ami (s'il le partage), sans ses œuvres masquées, et sans ses notes s'il les cache.
 */
export default async function BilanPage({ params, searchParams }: { params: Promise<{ annee: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requirePageUser();
  const year = Number((await params).annee);
  if (!Number.isInteger(year) || year < 1970 || year > 2100) notFound();
  const de = (await searchParams).de;
  const of = Array.isArray(de) ? de[0] : de;
  const { env } = getCloudflareContext();
  const friend = of ? await friendView(env.DB, me.id, of, "bilan", `/bilan/${year}`) : null;
  if (of && !friend) return <FriendBlocked username={of} what="ses bilans" />;
  const userId = friend ? friend.member.id : me.id;
  const showRatings = friend ? friend.privacy.ratings : true;
  const suffix = friend ? `?de=${encodeURIComponent(friend.member.username)}` : "";
  const { timezone } = await getSettings(env.DB, userId);
  const today = localNow(timezone).date;
  const current = Number(today.slice(0, 4));
  const years = [...new Set([...(await bilanYears(env.DB, userId, friend !== null)), current])].filter((y) => y <= current).sort((a, b) => b - a);
  const whose = friend ? (
    <Link href={profileHref(friend.member.username)} className="hover:underline">
      {friend.member.username}
    </Link>
  ) : null;

  const selector = (
    <nav className="flex flex-wrap gap-2" aria-label="Années">
      {years.map((y) => (
        <Link
          key={y}
          href={`/bilan/${y}${suffix}`}
          aria-current={y === year ? "page" : undefined}
          className={`rounded-full px-3.5 py-1.5 text-[13px] ${y === year ? "bg-accent font-bold text-black" : "border border-white/25 hover:border-white/50"} ${bilanOpen(y, today) ? "" : "opacity-60"}`}
        >
          {bilanOpen(y, today) ? y : `🔒 ${y}`}
        </Link>
      ))}
    </nav>
  );

  if (!bilanOpen(year, today)) {
    const days = Math.round((Date.parse(`${year}-12-31T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400_000);
    return (
      <ReveillonPage className="mx-auto max-w-5xl space-y-6 px-4 py-10">
        {selector}
        <div className={`${PANEL} monter p-10 text-center`}>
          <p className="text-5xl">🎁</p>
          <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
            {whose ? <>Le bilan {year} de {whose}</> : <>Ton bilan {year}</>} ouvre le 31 décembre
          </h1>
          <p className="mt-2 text-white/70">
            {days > 0 ? `Encore ${days} jour${days > 1 ? "s" : ""}` : ""}
            {friend ? "." : `${days > 0 ? " : " : ""}une notification te préviendra ce jour-là à 16 h.`}
          </p>
        </div>
      </ReveillonPage>
    );
  }

  const bilan = await getBilan(env.DB, userId, year, timezone, friend !== null);
  const empty = bilan.totals.activities === 0;
  const watched = bilan.totals.minutes;

  return (
    <ReveillonPage className="mx-auto max-w-6xl space-y-12 px-4 pb-14 pt-10">
      <section className="monter">
        {selector}
        <h1 className="mt-6 break-words font-display text-6xl font-bold leading-[0.95] sm:text-8xl">
          {whose ? (
            <>
              L&apos;année <em className="text-accent">{year}</em> de {whose}
            </>
          ) : (
            <>
              Ton année <em className="text-accent">{year}</em>
            </>
          )}
        </h1>
        <p className="mt-4 max-w-xl text-lg text-white/70">
          {empty
            ? "Aucune activité datée cette année."
            : `Une année à ${bilan.totals.works.toLocaleString("fr-FR")} œuvre${bilan.totals.works > 1 ? "s" : ""}. Voilà ce qu'elle a donné.`}
        </p>
      </section>

      {!empty && (
        <dl className="monter grid grid-cols-2 gap-3.5 [animation-delay:0.15s] md:grid-cols-3 lg:grid-cols-5">
          {[
            [hoursLabel(watched), "devant l'écran et la manette"],
            [bilan.totals.works.toLocaleString("fr-FR"), "œuvres"],
            [bilan.totals.completed.toLocaleString("fr-FR"), "terminées"],
            [bilan.totals.activeDays.toLocaleString("fr-FR"), "jours actifs"],
            [`${bilan.streak.days} j`, "plus longue série"],
          ].map(([value, label]) => (
            <div key={label} className="min-w-0 rounded-2xl border border-accent/30 bg-white/[0.03] p-5">
              <dt className="font-display text-4xl leading-none text-accent sm:text-5xl">{value}</dt>
              <dd className="mt-2 text-sm text-white/70">{label}</dd>
            </div>
          ))}
        </dl>
      )}

      {!empty && (
        <>
          {showRatings && bilan.types.some((t) => t.top.length > 0 || (t.topSeasons?.length ?? 0) > 0) && (
            <section className="space-y-4">
              <h2 className="type-titre">Tes podiums</h2>
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                {bilan.types.map((t) => (
                  <Fragment key={t.type}>
                    {t.top.length > 0 && (
                      <div className={`min-w-0 ${PANEL}`}>
                        <h3 className={`mb-3 text-xs font-semibold uppercase tracking-[0.12em] ${TYPE_TEXT[t.type]}`}>{TYPE_LABELS[t.type]}</h3>
                        <ol className="flex gap-3 overflow-x-auto pb-1">
                          {t.top.map((w, i) => (
                            <li key={w.entryId} className="w-24 shrink-0 pl-1.5 pt-2 sm:w-28">
                              <div className="relative">
                                <Poster work={w} className={`w-full ${i === 0 ? "shadow-[0_0_0_2px_var(--accent),0_0_24px_color-mix(in_srgb,var(--accent)_35%,transparent)]" : ""}`} />
                                <span className={`absolute -left-1.5 -top-2 flex h-7 w-7 items-center justify-center rounded-full font-sans text-sm font-bold leading-none tabular-nums ${i === 0 ? "bg-accent text-black" : "bg-neutral-700 text-white"}`}>{i + 1}</span>
                              </div>
                              <p className="mt-1 truncate text-xs" title={w.title}>
                                {w.title}
                              </p>
                              <p className="text-xs text-amber-300">★ {starsLabel(w.rating)}</p>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {t.topSeasons && t.topSeasons.length > 0 && (
                      <div className={`min-w-0 ${PANEL}`}>
                        <h3 className={`mb-3 text-xs font-semibold uppercase tracking-[0.12em] ${TYPE_TEXT[t.type]}`}>Saisons de séries</h3>
                        <ol className="flex gap-3 overflow-x-auto pb-1">
                          {t.topSeasons.map((s, i) => (
                            <li key={`${s.work.entryId}-${s.season}`} className="w-24 shrink-0 pl-1.5 pt-2 sm:w-28">
                              <div className="relative">
                                <Poster work={s.work} className="w-full" />
                                <span className={`absolute -left-1.5 -top-2 flex h-7 w-7 items-center justify-center rounded-full font-sans text-sm font-bold leading-none tabular-nums ${i === 0 ? "bg-accent text-black" : "bg-neutral-700 text-white"}`}>{i + 1}</span>
                                <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1.5 text-xs font-semibold">S{s.season}</span>
                              </div>
                              <p className="mt-1 truncate text-xs" title={`${s.work.title} · ${s.name ?? `Saison ${s.season}`}`}>
                                {s.work.title}
                              </p>
                              <p className="truncate text-xs text-white/50">{s.name ?? `Saison ${s.season}`}</p>
                              <p className="text-xs text-amber-300">★ {starsLabel(s.rating)}</p>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </Fragment>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="type-titre">Par type</h2>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {bilan.types.map((t) => (
                <TypeCard key={t.type} t={t} showRatings={showRatings} />
              ))}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
            <div className={`min-w-0 ${PANEL}`}>
              <h2 className="type-titre mb-3 !text-[1.75rem]">Records</h2>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-accent">Mois le plus chargé</dt>
                  <dd className="text-base">
                    {bilan.busiestMonth ? `${capitalize(MONTHS_FR[bilan.busiestMonth.month])} · ${bilan.busiestMonth.activities} activités` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-accent">Jour de la semaine le plus chargé</dt>
                  <dd className="text-base">
                    {bilan.busiestWeekday ? `${capitalize(WEEKDAYS_FR[bilan.busiestWeekday.weekday])} · ${bilan.busiestWeekday.activities} activités` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-accent">Plus longue série, tous types</dt>
                  <dd className="text-base">{streakLabel(bilan.streak)}</dd>
                </div>
              </dl>
            </div>
            <div className={`min-w-0 lg:col-span-2 ${PANEL}`}>
              <h2 className="type-titre mb-3 !text-[1.75rem]">Mois par mois</h2>
              <MonthChart months={bilan.months} />
            </div>
          </section>

          {!friend && <BilanExport bilan={bilan} />}
        </>
      )}
    </ReveillonPage>
  );
}
