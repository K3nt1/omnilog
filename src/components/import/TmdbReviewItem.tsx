"use client";

import { useState } from "react";
import type { ImportItemResult, LetterboxdFilm, MatchCandidate } from "@/lib/import/types";
import type { SearchResponse } from "@/lib/types";

/** Choix fait à la validation : fiche TMDB, ou anime MyAnimeList (`type` « anime », `tmdbId` = identifiant MAL). */
export type TmdbPick = { tmdbId: string; type: "movie" | "tv" | "anime"; allowMerge?: boolean; keepTmdb?: boolean };

/** L'entrée à réimporter avec ce choix. */
export const applyPick = (film: LetterboxdFilm, pick: TmdbPick): LetterboxdFilm =>
  pick.type === "anime"
    ? { ...film, forceMalId: pick.tmdbId, forceTmdbId: undefined, forceType: undefined }
    : { ...film, forceTmdbId: pick.tmdbId, forceType: pick.type, allowMerge: pick.allowMerge, keepTmdb: pick.keepTmdb };

/** https://www.themoviedb.org/movie/603-the-matrix, /fr/tv/1399… -> { type, id } */
const TMDB_URL = /themoviedb\.org\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?(movie|tv)\/(\d+)/;

/**
 * Une entrée à valider (Letterboxd, JustWatch) : fiches TMDB proposées, autre recherche ou lien TMDB collé, ou ignorer.
 * `sourceLink` : lien vers l'entrée d'origine (Letterboxd).
 */
export function TmdbReviewItem({
  result,
  film,
  conflictLabel,
  disabled,
  onPick,
  onIgnore,
  sourceLink,
}: {
  result: ImportItemResult;
  film: LetterboxdFilm;
  conflictLabel: string | undefined;
  disabled: boolean;
  onPick: (pick: TmdbPick) => Promise<void>;
  onIgnore: () => void;
  sourceLink?: { href: string; label: string } | null;
}) {
  const [query, setQuery] = useState(film.name);
  const [extra, setExtra] = useState<MatchCandidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const link = query.match(TMDB_URL);
  const conflictTmdbId = result.status === "conflict" ? result.tmdbId : undefined;
  const candidates = [
    ...(result.candidates ?? []),
    ...extra.filter((c) => !result.candidates?.some((r) => r.tmdbId === c.tmdbId && r.mediaType === c.mediaType)),
  ];

  async function pick(p: TmdbPick) {
    setBusy(true);
    await onPick(p);
    setBusy(false);
  }

  async function search() {
    setSearchError(null);
    if (link) {
      await pick({ tmdbId: link[2], type: link[1] as "movie" | "tv" });
      return;
    }
    try {
      const params = new URLSearchParams({ q: query.trim(), types: "movie,tv,anime" });
      const res = await fetch(`/api/search?${params}`);
      const json = (await res.json()) as SearchResponse & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Recherche impossible.");
      setExtra(
        json.results.flatMap((r): MatchCandidate[] =>
          (r.type === "movie" || r.type === "tv" || r.type === "anime") && r.source !== "manual"
            ? [{ tmdbId: r.externalId, mediaType: r.type, title: r.title, originalTitle: r.originalTitle, year: r.year, posterUrl: r.posterUrl }]
            : [],
        ),
      );
      if (json.results.length === 0) setSearchError("Aucun résultat. Essaie le titre français ou original, ou colle un lien TMDB.");
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : "Recherche impossible.");
    }
  }

  return (
    <li className="rounded-xl border border-white/10 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">
          {result.label}
          <span className="ml-2 text-xs text-white/50">
            {film.typeHint === "tv" ? "série · " : ""}
            {film.status === "completed" ? (film.liked ? "vu ❤" : "vu") : "watchlist"}
            {result.status === "not_found" && ` · ${result.message ?? "aucun résultat"}`}
          </span>
          {sourceLink && (
            <a href={sourceLink.href} target="_blank" rel="noreferrer" className="ml-2 text-xs text-sky-300 hover:underline">
              {sourceLink.label} ↗
            </a>
          )}
        </p>
        <button type="button" onClick={onIgnore} className="text-xs text-white/50 hover:text-white">
          Ignorer
        </button>
      </div>

      {result.status === "conflict" && (
        <div className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          {result.message} {conflictLabel && <>Autre entrée : « {conflictLabel} ».</>}
          {conflictTmdbId && (
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => pick({ tmdbId: conflictTmdbId, type: result.tmdbType ?? "movie", allowMerge: true })}
              className="ml-2 rounded-md bg-amber-400/20 px-2 py-0.5 text-xs hover:bg-amber-400/30 disabled:opacity-40"
            >
              C&apos;est bien la même œuvre
            </button>
          )}
        </div>
      )}

      {result.animeCheck && (
        <div className="mb-3 rounded-lg bg-violet-500/10 px-3 py-2 text-sm text-violet-200">
          Ça ressemble à un anime : choisis son entrée MyAnimeList pour le ranger dans Animes, ou garde-le{" "}
          {result.tmdbType === "tv" ? "en série" : "en film"}.
          {result.tmdbId && (
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => pick({ tmdbId: result.tmdbId!, type: result.tmdbType ?? "movie", keepTmdb: true })}
              className="ml-2 rounded-md bg-violet-400/20 px-2 py-0.5 text-xs hover:bg-violet-400/30 disabled:opacity-40"
            >
              Garder {result.tmdbType === "tv" ? "en série" : "en film"}
            </button>
          )}
        </div>
      )}

      {candidates.length > 0 && (
        <ul className="mb-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
          {candidates.map((c) => (
            <li key={`${c.mediaType}:${c.tmdbId}`}>
              <button
                type="button"
                disabled={disabled || busy}
                onClick={() => pick({ tmdbId: c.tmdbId, type: c.mediaType })}
                className="group w-full text-left disabled:opacity-40"
                title="C'est celui-ci"
              >
                <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-white/5 ring-emerald-400 group-hover:ring-2">
                  {c.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center p-1 text-center text-[10px] text-white/40">
                      Pas d&apos;affiche
                    </div>
                  )}
                  {c.mediaType !== "movie" && (
                    <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px]">{c.mediaType === "tv" ? "Série" : "Anime"}</span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-xs">{c.title}</p>
                <p className="text-[11px] text-white/50">{[c.year, c.originalTitle].filter(Boolean).join(" · ")}</p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Titre (film, série, anime), ou lien themoviedb.org/movie/…"
          className="flex-1 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm outline-none focus:border-white/40"
        />
        <button
          type="button"
          disabled={disabled || busy || query.trim().length < 2}
          onClick={search}
          className="rounded-md bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-40"
        >
          {link ? `Importer ce lien (${link[1] === "tv" ? "série" : "film"})` : "Chercher autrement"}
        </button>
      </div>
      {searchError && <p className="mt-2 text-xs text-red-300">{searchError}</p>}
      {busy && <p className="mt-2 text-xs text-white/50">Import…</p>}
    </li>
  );
}
