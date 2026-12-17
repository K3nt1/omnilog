// Animes rangés dans Animes (v1.1) : une fiche TMDB (série ou film d'animation japonais) retrouve ses entrées
// MyAnimeList grâce aux tables anime_episode_map (0037) et anime_movie_map (0038). Sert à l'import (JustWatch,
// Letterboxd) et à « Ranger mes animes » (séries et films déjà importés).
import { upsertImportedEntry, upsertMedia } from "./library";
import { getMalDetails } from "./sources/mal";
import { tmdbGet } from "./sources/tmdb";
import type { LibraryStatus } from "./types";
import type { UserId } from "./user";

/** Genre « Animation » chez TMDB. */
export const TMDB_ANIMATION = 16;

/**
 * Entrées MAL d'une fiche TMDB, dans l'ordre de l'histoire (saison TMDB, puis premier épisode).
 * Les épisodes spéciaux (saison 0 : OVA, films récap…) ne comptent pas.
 */
export async function malIdsForTmdb(db: D1Database, type: "movie" | "tv", tmdbId: string | number): Promise<number[]> {
  if (type === "movie") {
    const { results } = await db.prepare("SELECT mal_id FROM anime_movie_map WHERE tmdb_id = ? ORDER BY mal_id").bind(Number(tmdbId)).all<{ mal_id: number }>();
    return results.map((r) => r.mal_id);
  }
  const { results } = await db
    .prepare(
      `SELECT mal_id, MIN(tmdb_season * 100000 + tmdb_from) AS ord FROM anime_episode_map
       WHERE tmdb_id = ? AND tmdb_season > 0 GROUP BY mal_id ORDER BY ord, mal_id`,
    )
    .bind(Number(tmdbId))
    .all<{ mal_id: number }>();
  return results.map((r) => r.mal_id);
}

/** Ça ressemble à un anime : genre Animation et langue originale japonaise (ou pays : Japon). */
export const looksAnime = (genreIds: number[], language: string | null | undefined, countries: string[] = []) =>
  genreIds.includes(TMDB_ANIMATION) && (language === "ja" || countries.includes("JP"));

/** Même test d'après la fiche TMDB complète (fiche choisie à la main, sans résultat de recherche). */
export async function tmdbLooksAnime(token: string, type: "movie" | "tv", tmdbId: string): Promise<boolean> {
  const d = await tmdbGet<{ genres?: { id: number }[]; original_language?: string; origin_country?: string[] }>(token, `/${type}/${Number(tmdbId)}`);
  return looksAnime((d.genres ?? []).map((g) => g.id), d.original_language, d.origin_country ?? []);
}

export interface AnimeImport {
  /** Entrées MAL, dans l'ordre (la première reçoit note, critique et favori). */
  malIds: number[];
  /** Vu : toutes les entrées terminées ; à voir : seulement la première. */
  status: "completed" | "planned";
  rating: number | null;
  review: string | null;
  isFavorite: boolean;
  completedAt: string | null;
  addedAt: string | null;
}

/** Crée (ou complète) les entrées anime ; renvoie fiches et entrées créées, dans l'ordre. */
export async function importAsAnime(
  env: CloudflareEnv,
  userId: UserId,
  a: AnimeImport,
): Promise<{ mediaId: number; entryId: number; title: string }[]> {
  const ids = a.status === "planned" ? a.malIds.slice(0, 1) : a.malIds;
  const out: { mediaId: number; entryId: number; title: string }[] = [];
  for (const [i, malId] of ids.entries()) {
    const details = await getMalDetails(env.MAL_CLIENT_ID, "anime", String(malId));
    const mediaId = await upsertMedia(env.DB, details);
    const first = i === 0;
    const entryId = await upsertImportedEntry(env.DB, userId, mediaId, "anime", {
      status: a.status as LibraryStatus,
      rating: first ? a.rating : null,
      review: first ? a.review : null,
      isFavorite: first && a.isFavorite,
      currentEpisode: null,
      currentChapter: null,
      startedAt: null,
      completedAt: a.status === "completed" ? a.completedAt : null,
      addedAt: a.addedAt,
    });
    out.push({ mediaId, entryId, title: details.title });
  }
  return out;
}
