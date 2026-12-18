import { getComicVineFiche } from "./comicvine";
import { getIgdbFiche } from "./igdb";
import { getMalFiche } from "./mal";
import { getTmdbFiche } from "./tmdb";
import { cached } from "../source-cache";
import { getOmdbScores } from "../sources/omdb";
import { tmdbGet } from "../sources/tmdb";
import type { MediaType } from "../types";
import type { MediaFiche } from "./types";

export type { MediaFiche } from "./types";

/** Fiche complète, en direct depuis la source de l'œuvre. `region` : pays pour « Où regarder » (ex. « CY »). */
export async function getFiche(env: CloudflareEnv, type: MediaType, externalId: string, region: string): Promise<MediaFiche> {
  switch (type) {
    case "movie":
    case "tv": {
      const fiche = await getTmdbFiche(env.TMDB_API_TOKEN, type, externalId, region);
      return withImdb(env, fiche, imdbFromLinks(fiche));
    }
    case "anime": {
      const fiche = await getMalFiche(env.MAL_CLIENT_ID, type, externalId);
      const found = await animeImdb(env, externalId).catch(() => null);
      return found ? withImdb(env, fiche, found.imdbId, found.series ? "IMDb · toute la série" : "IMDb", false) : fiche;
    }
    case "manga":
      return getMalFiche(env.MAL_CLIENT_ID, type, externalId);
    case "game":
      return getIgdbFiche(env, externalId);
    case "comic":
      return getComicVineFiche(env, externalId);
  }
}

/** Identifiant IMDb d'une fiche TMDB (son lien IMDb). */
export const imdbFromLinks = (fiche: MediaFiche) =>
  fiche.links.map((l) => /imdb\.com\/title\/(tt\d+)/.exec(l.url)?.[1]).find((id): id is string => Boolean(id)) ?? null;

/** Lien de recherche AlloCiné (pas d'API) sur le titre de l'œuvre. */
export const allocineSearch = (title: string) => `https://www.allocine.fr/rechercher/?q=${encodeURIComponent(title)}`;

/**
 * Notes IMDb, Rotten Tomatoes, Metacritic (OMDb) ajoutées après celles de la source ; lien AlloCiné pour les films
 * et séries. Sans identifiant IMDb, sans clé OMDb ou en cas d'échec : la fiche telle quelle.
 */
async function withImdb(env: CloudflareEnv, fiche: MediaFiche, imdbId: string | null, label?: string, allocine = true): Promise<MediaFiche> {
  const scores = imdbId ? await getOmdbScores(env.DB, env.OMDB_API_KEY, imdbId, label) : [];
  const links = allocine ? [...fiche.links, { label: "AlloCiné", url: allocineSearch(fiche.title) }] : fiche.links;
  return { ...fiche, scores: [...fiche.scores, ...scores], links };
}

/**
 * Anime → identifiant IMDb : sa série ou son film TMDB (correspondance MAL ↔ TMDB), puis les identifiants externes
 * TMDB. Gardé 30 jours. `series` : la note IMDb porte sur toute la série TMDB, pas sur cette saison.
 */
async function animeImdb(env: CloudflareEnv, malId: string): Promise<{ imdbId: string; series: boolean } | null> {
  if (!/^\d{1,9}$/.test(malId)) return null;
  const tv = await env.DB.prepare("SELECT tmdb_id FROM anime_episode_map WHERE mal_id = ? AND tmdb_season > 0 ORDER BY tmdb_season LIMIT 1")
    .bind(Number(malId))
    .first<{ tmdb_id: number }>();
  const movie = tv
    ? null
    : await env.DB.prepare("SELECT tmdb_id FROM anime_movie_map WHERE mal_id = ? LIMIT 1").bind(Number(malId)).first<{ tmdb_id: number }>();
  const target = tv ? { type: "tv", id: tv.tmdb_id } : movie ? { type: "movie", id: movie.tmdb_id } : null;
  if (!target) return null;
  const ids = await cached<{ imdb_id?: string | null }>(env.DB, `tmdb-ids:${target.type}:${target.id}`, 30 * 24 * 3600 * 1000, () =>
    tmdbGet<{ imdb_id?: string | null }>(env.TMDB_API_TOKEN, `/${target.type}/${target.id}/external_ids`),
  );
  return ids.imdb_id ? { imdbId: ids.imdb_id, series: target.type === "tv" } : null;
}
