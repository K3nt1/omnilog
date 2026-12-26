"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SeasonEpisodeResponse } from "@/lib/fiche/types";
import Link from "next/link";
import { dateLabel, durationLabel, episodeHref, starsLabel } from "@/lib/labels";
import type { SeasonInfo } from "@/lib/types";
import { RichText } from "../RichText";
import { isBlankRich } from "@/lib/rich-text";
import { RichEditor, SpoilerCheckbox } from "../rich/RichEditor";
import { PROGRESS_EVENT, useAction } from "../useAction";
import type { SeasonReviewLine } from "@/lib/season-reviews";
import { DateInput, datedBody } from "./DateInput";
import { SeasonReviewsBlock } from "./SeasonReviews";
import { StarRating } from "./StarRating";

type Loaded = { status: "loading" } | { status: "error"; message: string } | { status: "done"; episodes: SeasonEpisodeResponse[] };

const pad = (n: number) => String(n).padStart(2, "0");
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** Actions sur un épisode : cocher (avec note / critique), noter, écrire la critique, retirer. */
export function EpisodeActions({
  entryId,
  season,
  e,
  onChange,
}: {
  entryId: number;
  season: number;
  e: SeasonEpisodeResponse;
  onChange?: () => void;
}) {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(e.watched?.review ?? "");
  const [spoiler, setSpoiler] = useState(e.watched?.spoiler === true);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const done = async (ok: boolean) => {
    if (ok) {
      setOpen(false);
      onChange?.();
    }
  };
  /** Coche l'épisode : avec une note (étoiles cliquées directement) ou avec la critique écrite. */
  const mark = (details: { rating?: number; withReview?: boolean } = {}) =>
    run("mark", `/api/library/${entryId}/progress`, {
      kind: "markEpisode",
      season,
      episode: e.number,
      ...datedBody(date),
      ...(details.rating !== undefined ? { rating: details.rating } : {}),
      ...(details.withReview ? { review: isBlankRich(review) ? null : review, spoiler: spoiler && !isBlankRich(review) } : {}),
    }).then(done);
  const save = (patch: Record<string, unknown>) => run("save", `/api/journal/${e.watched!.logId}`, patch, "PATCH").then(done);
  const button = "rounded-md px-2 py-1 text-xs disabled:opacity-50";

  return (
    <div className="space-y-1.5 text-right text-xs">
      {e.watched ? (
        <>
          <p className="text-emerald-300">{e.watched.undated ? "✓ Vu" : `✓ Vu le ${dateLabel(e.watched.at)}`}</p>
          {e.watched.count > 1 && <p className="text-white/50">{e.watched.count} visionnages</p>}
          <div className="flex justify-end">
            <StarRating small value={e.watched.rating} onChange={(r) => save({ rating: r })} disabled={busy !== null} />
          </div>
          <div className="flex justify-end gap-1">
            <button type="button" onClick={() => setOpen((v) => !v)} className={`${button} bg-white/10 hover:bg-white/20`}>
              {e.watched.review ? "Modifier la critique" : "+ Critique"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => run("unmark", `/api/journal/${e.watched!.logId}`, null, "DELETE").then(done)}
              className={`${button} text-white/50 hover:text-rose-300`}
            >
              Retirer
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Étoiles vides : cliquer une note coche l'épisode avec cette note. */}
          <div className="flex justify-end">
            <StarRating small value={null} onChange={(r) => r !== null && void mark({ rating: r })} disabled={busy !== null} />
          </div>
          <div className="flex justify-end gap-1">
            <button type="button" disabled={busy !== null} onClick={() => mark()} className={`${button} bg-white font-medium text-black hover:bg-white/90`}>
              {busy === "mark" ? "…" : "✓ Vu"}
            </button>
            <button type="button" onClick={() => setOpen((v) => !v)} className={`${button} bg-white/10 hover:bg-white/20`}>
              + Critique
            </button>
          </div>
        </>
      )}
      {open && (
        <div className="editeur-ouvert space-y-2 rounded-md bg-black/30 p-2 text-left">
          {!e.watched && (
            <div className="flex flex-wrap items-center gap-2">
              <DateInput value={date} onChange={setDate} />
            </div>
          )}
          <RichEditor value={e.watched?.review ?? ""} onChange={setReview} placeholder="Ta critique de l'épisode…" label="Critique" minRows={2} />
          {!isBlankRich(review) && <SpoilerCheckbox checked={spoiler} onChange={setSpoiler} />}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => (e.watched ? save({ review: isBlankRich(review) ? null : review, spoiler: spoiler && !isBlankRich(review) }) : mark({ withReview: true }))}
            className={`${button} bg-white font-medium text-black hover:bg-white/90`}
          >
            {e.watched ? "Enregistrer" : "✓ Vu, avec la critique"}
          </button>
        </div>
      )}
      {error && <p className="text-rose-400">{error}</p>}
    </div>
  );
}

/** Image d'un épisode / d'un numéro : un lien vers sa page quand il y en a une. */
export function Thumb({ href, className, children }: { href?: string; className: string; children: React.ReactNode }) {
  if (!href) return <div className={className}>{children}</div>;
  return (
    <Link href={href} className={`${className} block transition hover:opacity-80`} tabIndex={-1} aria-hidden>
      {children}
    </Link>
  );
}

/** Un épisode (série : « S02E05 » ; anime : `code` « Épisode 5 », avec les mentions filler / récap). */
export function Episode({
  season,
  e,
  entryId,
  onChange,
  code,
  href,
}: {
  season: number;
  e: SeasonEpisodeResponse & { filler?: boolean; recap?: boolean };
  entryId: number | null;
  onChange: () => void;
  code?: string;
  /** Page de l'épisode (titre et image cliquables). */
  href?: string;
}) {
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:flex-wrap">
      <Thumb href={href} className="aspect-video w-full shrink-0 overflow-hidden rounded-md bg-white/5 sm:w-44">
        {e.stillUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={e.stillUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        )}
      </Thumb>
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-xs text-white/50">
          {[code ?? `S${pad(season)}E${pad(e.number)}`, e.runtimeMinutes ? durationLabel(e.runtimeMinutes) : null, e.airDate ? dateLabel(e.airDate) : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="font-medium">
          {href ? (
            <Link href={href} className="hover:underline">
              {e.name}
            </Link>
          ) : (
            e.name
          )}
          {e.filler && <span className="ml-2 rounded bg-amber-400/15 px-1.5 py-0.5 align-middle text-[11px] font-normal text-amber-200" title="Épisode hors de l'histoire du manga">Filler</span>}
          {e.recap && <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 align-middle text-[11px] font-normal text-white/70" title="Résumé des épisodes précédents">Récap</span>}
        </p>
        {e.overview && <p className="mt-1 line-clamp-3 text-white/70">{e.overview}</p>}
        {e.watched?.review && <RichText text={e.watched.review} className="mt-2 border-l-2 border-sky-400/40 pl-3 text-white/80" />}
      </div>
      {/* Critique en cours d'écriture : les actions passent sous l'épisode, sur toute la largeur (comme sur téléphone). */}
      <div className="shrink-0 sm:w-44 sm:has-[.editeur-ouvert]:w-full">
        {entryId !== null ? (
          <EpisodeActions entryId={entryId} season={season} e={e} onChange={onChange} />
        ) : e.watched ? (
          <p className="text-right text-xs text-emerald-300">✓ Vu le {dateLabel(e.watched.at)}</p>
        ) : null}
      </div>
    </li>
  );
}

/** Saisons d'une série : chacune se déroule pour afficher ses épisodes (chargés à la demande). */
/** « ✓ Saison vue » : tous les épisodes de la saison au journal d'un coup (aujourd'hui, une autre date ou sans date). */
function SeasonMark({ entryId, season, allWatched }: { entryId: number; season: number; allWatched: boolean }) {
  const { run, busy, error } = useAction();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => run("season", `/api/library/${entryId}/progress`, { kind: "markSeason", season, ...datedBody(date) })}
        className="rounded-lg bg-white px-3 py-1.5 font-medium text-black hover:bg-white/90 disabled:opacity-50"
      >
        {busy === "season" ? "…" : allWatched ? "✓ Saison revue" : "✓ Saison vue"}
      </button>
      <DateInput value={date} onChange={setDate} />
      <span className="text-xs text-white/50">{allWatched ? "Ajoute un revisionnage de chaque épisode." : "Coche les épisodes pas encore vus."}</span>
      {error && <p className="w-full text-xs text-rose-400">{error}</p>}
    </div>
  );
}

export function SeasonList({
  tmdbId,
  seasons,
  entryId,
  reviews = [],
}: {
  tmdbId: string;
  seasons: SeasonInfo[];
  entryId: number | null;
  /** Tes notes / critiques de saison, la plus récente d'abord. */
  reviews?: SeasonReviewLine[];
}) {
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [loaded, setLoaded] = useState<Record<number, Loaded>>({});

  // Saisons ouvertes, à recharger quand une action est faite ailleurs sur la page (épisode vu dans le bandeau…).
  const openRef = useRef<Set<number>>(new Set());

  /** (Re)charge les épisodes d'une saison et tes visionnages. */
  const load = useCallback(
    async (season: number) => {
      try {
        const res = await fetch(`/api/fiche/tv/${tmdbId}/saison/${season}`);
        const json = (await res.json()) as { episodes?: SeasonEpisodeResponse[]; error?: string };
        if (!res.ok || !json.episodes) throw new Error(json.error ?? "Saison indisponible.");
        setLoaded((l) => ({ ...l, [season]: { status: "done", episodes: json.episodes! } }));
      } catch (e) {
        setLoaded((l) => ({ ...l, [season]: { status: "error", message: e instanceof Error ? e.message : "Saison indisponible." } }));
      }
    },
    [tmdbId],
  );

  useEffect(() => {
    const reload = () => openRef.current.forEach((season) => void load(season));
    window.addEventListener(PROGRESS_EVENT, reload);
    return () => window.removeEventListener(PROGRESS_EVENT, reload);
  }, [load]);

  async function toggle(season: number) {
    const next = new Set(open);
    if (next.has(season)) {
      next.delete(season);
      setOpen(next);
      openRef.current = next;
      return;
    }
    next.add(season);
    setOpen(next);
    openRef.current = next;
    if (loaded[season]?.status === "done" || loaded[season]?.status === "loading") return;
    setLoaded((l) => ({ ...l, [season]: { status: "loading" } }));
    await load(season);
  }

  // Saisons dans l'ordre, épisodes spéciaux (saison 0) à la fin.
  const sorted = [...seasons].sort((a, b) => (a.seasonNumber || 1e6) - (b.seasonNumber || 1e6));

  return (
    <ul className="space-y-2">
      {sorted.map((s) => {
        const state = loaded[s.seasonNumber];
        const isOpen = open.has(s.seasonNumber);
        const watched = state?.status === "done" ? state.episodes.filter((e) => e.watched).length : null;
        const seasonReviews = reviews.filter((r) => r.season === s.seasonNumber);
        // Ta note la plus récente pour la saison (les critiques sans note ne comptent pas).
        const myRating = seasonReviews.find((r) => r.rating !== null)?.rating ?? null;
        return (
          <li key={s.seasonNumber} className="rounded-lg bg-white/5 ring-1 ring-white/10">
            <button
              type="button"
              onClick={() => toggle(s.seasonNumber)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-white/5"
            >
              <span className="font-medium">
                <span className={`mr-2 inline-block transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                {s.name ?? (s.seasonNumber === 0 ? "Épisodes spéciaux" : `Saison ${s.seasonNumber}`)}
              </span>
              <span className="flex flex-wrap items-baseline justify-end gap-x-2 text-white/60">
                {myRating !== null && <span className="text-amber-300">★ {starsLabel(myRating)}</span>}
                {s.score ? <span title="Note TMDB de la saison">TMDB {s.score.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</span> : null}
                <span>
                  {[
                    watched !== null && watched > 0 ? `${watched} vu${watched > 1 ? "s" : ""} sur ${s.episodeCount}` : plural(s.episodeCount, "épisode"),
                    s.airDate ? s.airDate.slice(0, 4) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
            {isOpen && (
              <div className="border-t border-white/10 px-4">
                {entryId !== null && s.seasonNumber > 0 && (
                  <div className="border-b border-white/10">
                    <SeasonReviewsBlock entryId={entryId} season={s.seasonNumber} reviews={seasonReviews} />
                  </div>
                )}
                {state?.status === "loading" && <p className="py-3 text-sm text-white/60">Chargement des épisodes…</p>}
                {state?.status === "error" && <p className="py-3 text-sm text-rose-400">{state.message}</p>}
                {state?.status === "done" &&
                  (state.episodes.length === 0 ? (
                    <p className="py-3 text-sm text-white/60">Aucun épisode connu.</p>
                  ) : (
                    <ul className="divide-y divide-white/10">
                      {entryId !== null && s.seasonNumber > 0 && (
                        <li className="py-3">
                          <SeasonMark entryId={entryId} season={s.seasonNumber} allWatched={state.episodes.every((e) => e.watched)} />
                        </li>
                      )}
                      {state.episodes.map((e) => (
                        <Episode
                          key={`${e.number}-${e.watched?.logId ?? "non-vu"}`}
                          season={s.seasonNumber}
                          e={e}
                          entryId={entryId}
                          onChange={() => undefined}
                          href={episodeHref(tmdbId, s.seasonNumber, e.number)}
                        />
                      ))}
                    </ul>
                  ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
