// Jikan (API non officielle de MyAnimeList, sans clé) : liste des épisodes d'un anime, avec filler / récap.
// Doc : https://docs.api.jikan.moe/ — 100 épisodes par page, limites : 3 requêtes / s, 60 / min (d'où le cache).
import { cached } from "../source-cache";
import { fetchJson } from "./http";

export interface JikanEpisode {
  number: number;
  title: string | null;
  airDate: string | null;
  filler: boolean;
  recap: boolean;
}

interface JikanPage {
  data: { mal_id: number; title: string | null; aired: string | null; filler: boolean; recap: boolean }[];
  pagination: { last_visible_page: number; has_next_page: boolean };
}

export interface JikanEpisodePage {
  episodes: JikanEpisode[];
  lastPage: number;
}

export const JIKAN_PAGE_SIZE = 100;
const DAY = 24 * 3600 * 1000;

/** Page `page` (100 épisodes) des épisodes de l'anime MAL `malId`. Gardée 1 jour (7 jours si la page est complète). */
export function jikanEpisodes(db: D1Database | undefined, malId: number, page: number): Promise<JikanEpisodePage> {
  return cached<JikanEpisodePage>(
    db,
    `jikan:episodes:${malId}:${page}`,
    (value) => (value.episodes.length >= JIKAN_PAGE_SIZE ? 7 * DAY : DAY),
    async () => {
      const json = await fetchJson<JikanPage>("Jikan", `https://api.jikan.moe/v4/anime/${malId}/episodes?page=${page}`);
      return {
        episodes: json.data.map((e) => ({
          number: e.mal_id,
          title: e.title || null,
          airDate: e.aired ? e.aired.slice(0, 10) : null,
          filler: e.filler === true,
          recap: e.recap === true,
        })),
        lastPage: json.pagination.last_visible_page || 1,
      };
    },
  );
}
