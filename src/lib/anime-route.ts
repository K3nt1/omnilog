// Animes rangés dans Animes (v1.1) : une fiche TMDB (série ou film d'animation japonais) retrouve ses entrées
// MyAnimeList grâce aux tables anime_episode_map (0037) et anime_movie_map (0038). Sert à l'import (JustWatch,
// Letterboxd) et à « Ranger mes animes » (séries et films déjà importés).
import { upsertImportedEntry, upsertMedia } from "./library";
import { getMalDetails } from "./sources/mal";
import { cached } from "./source-cache";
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

/** Tu as remis cette fiche TMDB hors d'Animes (« Changer de type ») : elle n'y est plus rangée automatiquement. */
export async function isOptedOut(db: D1Database, userId: UserId, type: "movie" | "tv", tmdbId: string | number): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 AS ok FROM anime_optouts WHERE user_id = ? AND tmdb_type = ? AND tmdb_id = ?")
    .bind(userId, type, Number(tmdbId))
    .first<{ ok: number }>();
  return row !== null;
}

/** Œuvre japonaise : langue originale japonaise, ou pays d'origine Japon. */
export const isJapanese = (language: string | null | undefined, countries: string[] = []) => language === "ja" || countries.includes("JP");

/** Ça ressemble à un anime : genre Animation et œuvre japonaise. */
export const looksAnime = (genreIds: number[], language: string | null | undefined, countries: string[] = []) =>
  genreIds.includes(TMDB_ANIMATION) && isJapanese(language, countries);

interface TmdbOrigin {
  genres: number[];
  language: string | null;
  countries: string[];
}

/** Genres, langue et pays d'origine d'une fiche TMDB (gardés 30 jours). */
async function tmdbOrigin(env: CloudflareEnv, type: "movie" | "tv", tmdbId: string | number): Promise<TmdbOrigin> {
  return cached<TmdbOrigin>(env.DB, `tmdb-origine:${type}:${Number(tmdbId)}`, 30 * 24 * 3600 * 1000, async () => {
    const d = await tmdbGet<{ genres?: { id: number }[]; original_language?: string; origin_country?: string[]; production_countries?: { iso_3166_1: string }[] }>(
      env.TMDB_API_TOKEN,
      `/${type}/${Number(tmdbId)}`,
    );
    return {
      genres: (d.genres ?? []).map((g) => g.id),
      language: d.original_language ?? null,
      countries: [...(d.origin_country ?? []), ...(d.production_countries ?? []).map((c) => c.iso_3166_1)],
    };
  });
}

/** Même test que looksAnime d'après la fiche TMDB complète (fiche choisie à la main, sans résultat de recherche). */
export async function tmdbLooksAnime(env: CloudflareEnv, type: "movie" | "tv", tmdbId: string): Promise<boolean> {
  const o = await tmdbOrigin(env, type, tmdbId);
  return looksAnime(o.genres, o.language, o.countries);
}

/**
 * Entrées MAL d'une fiche TMDB à ranger dans Animes : celles de la correspondance, seulement si l'œuvre est japonaise.
 * MyAnimeList référence aussi des animations chinoises (donghua : Ne Zha…) ou coréennes, qui restent en Films / Séries.
 */
export async function animeMalIds(env: CloudflareEnv, type: "movie" | "tv", tmdbId: string | number, userId?: UserId): Promise<number[]> {
  const ids = await malIdsForTmdb(env.DB, type, tmdbId);
  if (ids.length === 0) return [];
  // « Changer de type » : tu as dit que ce n'est pas un anime (migration 0041).
  if (userId !== undefined && (await isOptedOut(env.DB, userId, type, tmdbId))) return [];
  const o = await tmdbOrigin(env, type, tmdbId);
  return isJapanese(o.language, o.countries) ? ids : [];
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
