import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarMonth } from "@/components/calendar/CalendarMonth";
import { CalendarYear } from "@/components/calendar/CalendarYear";
import { calendarHref, toggleType, TYPE_COLORS, type CalendarState } from "@/components/calendar/links";
import { getMonth, getYear } from "@/lib/calendar";
import { friendView } from "@/lib/friend-view";
import { isDay, isMonth, parseTypes, shiftMonth, type CalendarAction } from "@/lib/calendar-shared";
import { TYPE_LABELS } from "@/lib/labels";
import { localNow } from "@/lib/local-time";
import { getSettings } from "@/lib/settings";
import { MEDIA_TYPES } from "@/lib/types";
import { requirePageUser } from "@/lib/auth";
import { profileHref } from "@/lib/friends-shared";
import { FriendBlocked } from "@/components/friends/FriendBlocked";
import { Ephemeride } from "@/components/ambiance/Papier";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Calendrier" };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const ACTIONS: [CalendarAction, string][] = [
  ["tout", "Tout"],
  ["vus", "Vu / lu / joué"],
  ["ajouts", "Ajouts"],
  ["sorties", "Sorties"],
];

/** Calendrier : vue Mois (par défaut) avec le détail d'un jour, et vue Année façon GitHub. */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requirePageUser();
  const params = await searchParams;
  const { env } = getCloudflareContext();
  // ?de=pseudo : le calendrier d'un ami (s'il le partage), à son heure, sans ses œuvres masquées.
  const of = first(params.de);
  const friend = of ? await friendView(env.DB, me.id, of, "calendar", "/calendrier") : null;
  if (of && !friend) return <FriendBlocked username={of} what="son calendrier" />;
  const userId = friend ? friend.member.id : me.id;
  const { timezone } = await getSettings(env.DB, userId);
  const today = localNow(timezone).date;
  const monthParam = first(params.mois);
  const month = isMonth(monthParam) ? monthParam : today.slice(0, 7);
  const dayParam = first(params.jour);
  const yearParam = Number(first(params.annee));
  const actionParam = first(params.action);
  const state: CalendarState = {
    view: first(params.vue) === "annee" ? "annee" : "mois",
    month,
    year: Number.isInteger(yearParam) && yearParam >= 1900 && yearParam <= 2200 ? yearParam : Number(today.slice(0, 4)),
    // Sans jour choisi : aujourd'hui s'il est dans le mois affiché.
    day: isDay(dayParam) && dayParam.startsWith(month) ? dayParam : !monthParam && !dayParam ? today : null,
    types: parseTypes(first(params.types)),
    action: actionParam === "vus" || actionParam === "ajouts" || actionParam === "sorties" ? actionParam : "tout",
    of: friend?.member.username ?? null,
  };

  const monthTitle = new Date(`${state.month}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  const tab = (active: boolean) => `rounded-full px-3.5 py-1.5 text-sm ${active ? "bg-neutral-900 font-semibold shadow-sm" : "text-white/70 hover:text-white"}`;
  const chip = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${active ? "border-white bg-white text-black" : "border-white/15 text-white/75 hover:border-white/40"}`;
  const nav = "grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-neutral-900 text-lg hover:border-white/35";
  const allTypes = state.types.length === MEDIA_TYPES.length;

  return (
    <main className="mx-auto max-w-7xl space-y-4 px-4 py-8">
      <section className="flex flex-wrap items-end gap-6 pb-2">
        <div className="hidden sm:block">
          <Ephemeride day={today} size="sm" />
        </div>
        <div className="monter min-w-0 flex-1 basis-80">
          <h1 className="text-sm font-semibold uppercase tracking-[0.12em] text-accent">
            {friend ? (
              <>
                Calendrier de{" "}
                <Link href={profileHref(friend.member.username)} className="underline-offset-2 hover:underline">
                  {friend.member.username}
                </Link>
              </>
            ) : (
              "Calendrier"
            )}
          </h1>
          <p className="mt-1 font-display text-5xl font-semibold leading-none first-letter:uppercase sm:text-6xl">{state.view === "mois" ? monthTitle : state.year}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href={state.view === "mois" ? calendarHref(state, { month: shiftMonth(state.month, -1), day: null }) : calendarHref(state, { year: state.year - 1 })}
              className={nav}
              aria-label="Précédent"
            >
              ‹
            </Link>
            <Link
              href={state.view === "mois" ? calendarHref(state, { month: shiftMonth(state.month, 1), day: null }) : calendarHref(state, { year: state.year + 1 })}
              className={nav}
              aria-label="Suivant"
            >
              ›
            </Link>
            <div className="ml-1 flex rounded-full bg-white/[0.07] p-0.5">
              <Link href={calendarHref(state, { view: "mois" })} className={tab(state.view === "mois")}>
                Mois
              </Link>
              <Link href={calendarHref(state, { view: "annee" })} className={tab(state.view === "annee")}>
                Année
              </Link>
            </div>
            {(state.view === "mois" ? state.month !== today.slice(0, 7) : state.year !== Number(today.slice(0, 4))) && (
              <Link href={calendarHref(state, { month: today.slice(0, 7), year: Number(today.slice(0, 4)), day: today })} className="ml-1 text-sm text-accent hover:underline">
                Aujourd&apos;hui
              </Link>
            )}
          </div>
        </div>
      </section>

      {state.view === "mois" && (
        <div className="flex flex-wrap gap-2">
          {ACTIONS.map(([action, label]) => (
            <Link key={action} href={calendarHref(state, { action })} scroll={false} className={chip(state.action === action)}>
              {label}
            </Link>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {MEDIA_TYPES.map((t) => (
          <Link key={t} href={calendarHref(state, { types: toggleType(state.types, t) })} scroll={false} className={chip(!allTypes && state.types.includes(t))}>
            <i className={`h-2 w-2 rounded-full ${TYPE_COLORS[t]}`} />
            {TYPE_LABELS[t]}
          </Link>
        ))}
      </div>

      {state.view === "mois" ? (
        <CalendarMonth state={state} {...await getMonth(env.DB, userId, state.month, {
            timeZone: timezone,
            types: state.types,
            action: state.action,
            today,
            friend: friend !== null,
            showRatings: friend ? friend.privacy.ratings : true,
            showReviews: friend ? friend.privacy.reviews : true,
            viewer: friend ? me.id : undefined,
          })} today={today} />
      ) : (
        <CalendarYear state={state} stats={await getYear(env.DB, userId, state.year, { timeZone: timezone, types: state.types, friend: friend !== null })} today={today} />
      )}
    </main>
  );
}
