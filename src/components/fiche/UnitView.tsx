import Link from "next/link";
import { TypeBackdrop } from "@/components/ambiance/Types";
import { profileHref } from "@/lib/friends-shared";
import { dateLabel, starsLabel } from "@/lib/labels";
import type { MediaType } from "@/lib/types";
import type { FriendUnitReview, UnitLog } from "@/lib/unit-page";
import { RichText } from "../RichText";
import { SpoilerGate } from "../rich/SpoilerGate";

export interface UnitNav {
  href: string;
  /** « S01E04 », « Épisode 4 », « #741 ». */
  code: string;
  title: string | null;
}

/**
 * Page d'un épisode (série, anime) ou d'un numéro de comic : image, résumé, date, durée ; tes visionnages / lectures,
 * ta note et ta critique (actions de la liste de la fiche), les notes et critiques de tes amis ; précédent / suivant.
 */
export function UnitView({
  type,
  work,
  code,
  title,
  image,
  meta,
  badges,
  overview,
  details,
  actions,
  logs,
  friends,
  prev,
  next,
  source,
}: {
  type: MediaType;
  work: { title: string; href: string; backdrop: string | null };
  code: string;
  title: string;
  image: { url: string; shape: "wide" | "poster" } | null;
  meta: string[];
  badges?: React.ReactNode;
  overview: string | null;
  /** Auteurs, personnages… (numéro de comic). */
  details?: { label: string; value: string }[];
  /** Actions (client) : étoiles, « ✓ Vu », « + Critique » ; null sans l'œuvre dans ta bibliothèque. */
  actions: React.ReactNode;
  logs: UnitLog[];
  friends: FriendUnitReview[];
  prev: UnitNav | null;
  next: UnitNav | null;
  source: { href: string; label: string } | null;
}) {
  const read = type === "comic";
  return (
    <TypeBackdrop type={type} className="pb-16">
      <div className="relative">
        {work.backdrop && (
          <div className="absolute inset-0 -z-10 h-72 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={work.backdrop} alt="" className="h-full w-full object-cover opacity-25" />
            <div className="absolute inset-0 bg-gradient-to-b from-neutral-950/30 via-neutral-950/70 to-neutral-950" />
          </div>
        )}
        <div className="mx-auto max-w-4xl space-y-8 px-4 pt-8 sm:pt-12">
          <Link href={work.href} className="inline-block text-sm text-white/60 hover:text-white">
            ← {work.title}
          </Link>

          <div className={`flex flex-col gap-6 ${image?.shape === "poster" ? "sm:flex-row" : ""}`}>
            {image && (
              <div
                className={`shrink-0 overflow-hidden rounded-xl bg-white/5 shadow-2xl ring-1 ring-white/15 ${image.shape === "poster" ? "w-40 self-center sm:w-52 sm:self-start" : "w-full"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.url} alt="" className={`w-full object-cover ${image.shape === "poster" ? "aspect-[2/3]" : "aspect-video"}`} />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-sm text-white/60">{[code, ...meta].join(" · ")}</p>
                <h1 className="type-titre mt-2 break-words text-3xl font-semibold leading-tight sm:text-4xl">{title}</h1>
                {badges && <div className="mt-2 flex flex-wrap gap-2">{badges}</div>}
              </div>
              {overview ? <p className="whitespace-pre-line text-white/80">{overview}</p> : <p className="text-sm text-white/50">Pas de résumé pour l&apos;instant.</p>}
              {details && details.length > 0 && (
                <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                  {details.map((d) => (
                    <div key={d.label} className="contents">
                      <dt className="text-white/50">{d.label}</dt>
                      <dd className="text-white/80">{d.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {source && (
                <a href={source.href} target="_blank" rel="noreferrer" className="inline-block text-xs text-white/50 hover:text-white">
                  {source.label} ↗
                </a>
              )}
            </div>
          </div>

          <section className="rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
            <h2 className="mb-2 text-sm font-semibold text-white/70">{read ? "Ta lecture" : "Ton visionnage"}</h2>
            {actions ?? (
              <p className="text-sm text-white/60">
                Ajoute{" "}
                <Link href={work.href} className="text-sky-300 hover:underline">
                  {work.title}
                </Link>{" "}
                à ta bibliothèque pour {read ? "cocher ce numéro" : "cocher cet épisode"} et le noter.
              </p>
            )}
          </section>

          {logs.length > 1 && (
            <section>
              <h2 className="type-titre mb-3 text-xl font-semibold">{read ? `Tes ${logs.length} lectures` : `Tes ${logs.length} visionnages`}</h2>
              <ul className="divide-y divide-white/10 rounded-lg bg-white/5 px-4 ring-1 ring-white/10">
                {logs.map((l) => (
                  <li key={l.id} className="space-y-1 py-3 text-sm">
                    <p className="text-xs text-white/50">
                      {l.undated ? "Sans date" : dateLabel(l.at)}
                      {l.rating !== null && <span className="text-amber-300"> · ★ {starsLabel(l.rating)}</span>}
                    </p>
                    {l.review && <RichText text={l.review} className="border-l-2 border-sky-400/40 pl-3 text-white/80" />}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {friends.length > 0 && (
            <section>
              <h2 className="type-titre mb-3 text-xl font-semibold">Mes amis</h2>
              <ul className="space-y-3">
                {friends.map((f) => (
                  <li key={f.username} className="space-y-1.5 rounded-lg bg-white/5 p-3 ring-1 ring-white/10">
                    <p className="flex flex-wrap items-center gap-x-2 text-sm">
                      <Link href={profileHref(f.username)} className="font-semibold text-sky-300 hover:underline">
                        {f.username}
                      </Link>
                      {f.rating !== null && <span className="text-xs text-amber-300">★ {starsLabel(f.rating)}</span>}
                      <span className="text-xs text-white/50">{f.at ? dateLabel(f.at) : "Sans date"}</span>
                    </p>
                    {f.review && (
                      <SpoilerGate hidden={f.spoiler}>
                        <RichText text={f.review} className="border-l-2 border-sky-400/40 pl-3 text-sm text-white/80" />
                      </SpoilerGate>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(prev || next) && (
            <nav className="grid gap-3 sm:grid-cols-2" aria-label={read ? "Numéros voisins" : "Épisodes voisins"}>
              {prev ? <NavLink nav={prev} side="prev" /> : <span className="hidden sm:block" />}
              {next && <NavLink nav={next} side="next" />}
            </nav>
          )}
        </div>
      </div>
    </TypeBackdrop>
  );
}

function NavLink({ nav, side }: { nav: UnitNav; side: "prev" | "next" }) {
  return (
    <Link
      href={nav.href}
      className={`block rounded-lg bg-white/5 px-4 py-3 ring-1 ring-white/10 hover:bg-white/10 ${side === "next" ? "text-right sm:col-start-2" : ""}`}
    >
      <span className="block text-xs text-white/50">{side === "prev" ? `← Précédent · ${nav.code}` : `${nav.code} · Suivant →`}</span>
      {nav.title && <span className="block truncate text-sm font-medium">{nav.title}</span>}
    </Link>
  );
}
