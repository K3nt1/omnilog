// TMDB : films et séries. Doc : https://developer.themoviedb.org/reference
import { fetchJson } from "./http";
import { resultKey, yearOf, type MediaDetails, type MediaType, type SearchResult } from "../types";

const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";

const poster = (path: string | null | undefined) => (path ? `${IMG}/w342${path}` : null);
const backdrop = (path: string | null | undefined) => (path ? `${IMG}/w1280${path}` : null);

function tmdb<T>(token: string, path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(API + path);
  for (const [key, value] of Object.entries({ language: "fr-FR", ...params })) {
    url.searchParams.set(key, value);
  }
  return fetchJson<T>("TMDB", url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
}

interface TmdbMultiItem {
  id: number;
  media_type: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  genre_ids?: number[];
  original_language?: string;
}

/** Genre « Animation » chez TMDB. */
const TMDB_ANIMATION = 16;

/** Genres TMDB (films et séries) : les résultats de recherche ne donnent que leurs identifiants. */
const TMDB_GENRES: Record<number, string[]> = {
  28: ["Action"], 12: ["Aventure"], 16: ["Animation"], 35: ["Comédie"], 80: ["Crime"], 99: ["Documentaire"],
  18: ["Drame"], 10751: ["Familial"], 14: ["Fantastique"], 36: ["Histoire"], 27: ["Horreur"], 10402: ["Musique"],
  9648: ["Mystère"], 10749: ["Romance"], 878: ["Science-Fiction"], 10770: ["Téléfilm"], 53: ["Thriller"],
  10752: ["Guerre"], 37: ["Western"], 10759: ["Action", "Aventure"], 10762: ["Enfants"], 10763: ["Information"],
  10764: ["Téléréalité"], 10765: ["Science-Fiction", "Fantastique"], 10766: ["Feuilleton"], 10767: ["Talk-show"],
  10768: ["Guerre", "Politique"],
};

/** Un résultat TMDB (recherche, mot-clé, collection) en résultat Omnilog. */
function toResult(item: TmdbMultiItem, type: "movie" | "tv"): SearchResult {
  const title = (type === "movie" ? item.title : item.name) ?? "Sans titre";
  const original = (type === "movie" ? item.original_title : item.original_name) ?? null;
  const externalId = String(item.id);
  return {
    key: resultKey(type, "tmdb", externalId),
    type,
    source: "tmdb",
    externalId,
    title,
    originalTitle: original && original !== title ? original : null,
    year: yearOf(type === "movie" ? item.release_date : item.first_air_date),
    posterUrl: poster(item.poster_path),
    libraryStatus: null,
    genres: [...new Set((item.genre_ids ?? []).flatMap((id) => TMDB_GENRES[id] ?? []))],
    matchTitles: [title, original].filter((t): t is string => !!t),
    animeLike: item.original_language === "ja" && (item.genre_ids ?? []).includes(TMDB_ANIMATION),
  };
}

/** Une page de résultats d'une source, et s'il y en a d'autres (« Voir plus »). */
export interface SearchPage {
  results: SearchResult[];
  more: boolean;
}

type TmdbPage = { results: TmdbMultiItem[]; page: number; total_pages: number };

/** Films ou séries (recherche dédiée : 20 résultats par page, sans les personnes). */
export async function searchTmdbType(token: string, query: string, type: "movie" | "tv", page = 1): Promise<SearchPage> {
  const data = await tmdb<TmdbPage>(token, `/search/${type}`, { query, include_adult: "false", page: String(page) });
  return { results: data.results.map((item) => toResult(item, type)), more: data.page < data.total_pages };
}

/** Recherche « multi » (films, séries, personnes mêlés) : les suggestions « Tu voulais dire… ? ». */
export async function searchTmdb(token: string, query: string, types: Set<MediaType>): Promise<SearchResult[]> {
  const data = await tmdb<{ results: TmdbMultiItem[] }>(token, "/search/multi", { query, include_adult: "false" });
  return data.results.flatMap((item): SearchResult[] =>
    item.media_type === "person" || !types.has(item.media_type) ? [] : [toResult(item, item.media_type)],
  );
}

export interface TmdbCollection {
  id: number;
  name: string;
  posterUrl: string | null;
}

/** Collections de films (« Collection Pokémon ») dont le nom correspond. */
export async function searchTmdbCollections(token: string, query: string): Promise<TmdbCollection[]> {
  const data = await tmdb<{ results: { id: number; name: string; poster_path?: string | null }[] }>(token, "/search/collection", { query, include_adult: "false" });
  return data.results.map((c) => ({ id: c.id, name: c.name, posterUrl: poster(c.poster_path) }));
}

/** Films d'une collection, dans l'ordre de sortie (sans date : à la fin). */
export async function getTmdbCollection(token: string, id: number): Promise<{ name: string; results: SearchResult[] }> {
  const data = await tmdb<{ name: string; parts: (TmdbMultiItem & { media_type?: string })[] }>(token, `/collection/${id}`);
  const parts = [...data.parts].sort((a, b) => (a.release_date || "9999").localeCompare(b.release_date || "9999"));
  return { name: data.name, results: parts.map((p) => toResult(p, "movie")) };
}

/**
 * Œuvres d'un mot-clé TMDB (« pokémon ») : le mot-clé dont le nom correspond le mieux, puis les films et les séries
 * qui le portent, les plus populaires d'abord. null : aucun mot-clé de ce nom.
 */
export async function searchTmdbKeyword(
  token: string,
  query: string,
  types: ("movie" | "tv")[],
  normalize: (s: string) => string,
): Promise<{ keyword: string; results: SearchResult[] } | null> {
  const found = await tmdb<{ results: { id: number; name: string }[] }>(token, "/search/keyword", { query });
  if (found.results.length === 0) return null;
  const wanted = normalize(query);
  const keyword = found.results.find((k) => normalize(k.name) === wanted) ?? found.results[0];
  const pages = await Promise.all(
    types.map((type) =>
      tmdb<TmdbPage>(token, `/discover/${type}`, { with_keywords: String(keyword.id), sort_by: "popularity.desc", include_adult: "false" }).then((d) =>
        d.results.map((item) => toResult(item, type)),
      ),
    ),
  );
  return { keyword: keyword.name, results: pages.flat() };
}

/** Résultat brut de /search/movie, utilisé par l'import pour retrouver un film. */
export interface TmdbMovieHit {
  id: number;
  title: string;
  original_title: string;
  release_date?: string;
  poster_path?: string | null;
  /** Pour reconnaître un anime à l'import (genre Animation + japonais). */
  original_language?: string;
  genre_ids?: number[];
  origin_country?: string[];
}

/**
 * Recherche de films par titre (+ année). En anglais par défaut : Letterboxd
 * exporte les titres anglais, la comparaison est donc bien plus fiable.
 */
export async function searchTmdbMovieHits(
  token: string,
  query: string,
  year: number | null,
  language = "en-US",
): Promise<TmdbMovieHit[]> {
  const params: Record<string, string> = { query, include_adult: "false", language };
  if (year) params.year = String(year);
  const data = await tmdb<{ results: TmdbMovieHit[] }>(token, "/search/movie", params);
  return data.results;
}

/**
 * Recherche de séries par titre (+ année de première diffusion), au même format que les films
 * (import JustWatch : une série de la watchlist).
 */
export async function searchTmdbTvHits(token: string, query: string, year: number | null, language = "fr-FR"): Promise<TmdbMovieHit[]> {
  const params: Record<string, string> = { query, include_adult: "false", language };
  if (year) params.first_air_date_year = String(year);
  const data = await tmdb<{
    results: {
      id: number;
      name: string;
      original_name: string;
      first_air_date?: string;
      poster_path?: string | null;
      original_language?: string;
      genre_ids?: number[];
      origin_country?: string[];
    }[];
  }>(token, "/search/tv", params);
  return data.results.map((r) => ({
    id: r.id,
    title: r.name,
    original_title: r.original_name,
    release_date: r.first_air_date,
    poster_path: r.poster_path,
    original_language: r.original_language,
    genre_ids: r.genre_ids,
    origin_country: r.origin_country,
  }));
}

export const tmdbPosterUrl = poster;

interface TmdbGenre {
  name: string;
}

interface TmdbMovie {
  id: number;
  title: string;
  original_title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string;
  runtime: number | null;
  status: string;
  genres: TmdbGenre[];
}

interface TmdbTv {
  id: number;
  name: string;
  original_name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date: string;
  episode_run_time: number[];
  in_production: boolean;
  number_of_episodes: number | null;
  genres: TmdbGenre[];
  seasons: { season_number: number; episode_count: number; name: string; air_date: string | null }[];
}

export async function getTmdbDetails(token: string, type: "movie" | "tv", id: string): Promise<MediaDetails> {
  if (type === "movie") {
    const m = await tmdb<TmdbMovie>(token, `/movie/${id}`);
    return {
      type,
      source: "tmdb",
      externalId: String(m.id),
      title: m.title,
      originalTitle: m.original_title !== m.title ? m.original_title : null,
      overview: m.overview || null,
      posterUrl: poster(m.poster_path),
      backdropUrl: backdrop(m.backdrop_path),
      releaseDate: m.release_date || null,
      runtimeMinutes: m.runtime || null,
      totalEpisodes: null,
      totalChapters: null,
      totalVolumes: null,
      isOngoing: false,
      seasons: [],
      extra: { genres: m.genres.map((g) => g.name), status: m.status },
    };
  }

  const s = await tmdb<TmdbTv>(token, `/tv/${id}`);
  return {
    type,
    source: "tmdb",
    externalId: String(s.id),
    title: s.name,
    originalTitle: s.original_name !== s.name ? s.original_name : null,
    overview: s.overview || null,
    posterUrl: poster(s.poster_path),
    backdropUrl: backdrop(s.backdrop_path),
    releaseDate: s.first_air_date || null,
    runtimeMinutes: s.episode_run_time[0] ?? null,
    totalEpisodes: s.number_of_episodes ?? null,
    totalChapters: null,
    totalVolumes: null,
    isOngoing: s.in_production,
    seasons: s.seasons.map((season) => ({
      seasonNumber: season.season_number,
      episodeCount: season.episode_count,
      name: season.name || null,
      airDate: season.air_date || null,
    })),
    extra: { genres: s.genres.map((g) => g.name) },
  };
}

/** Appel brut à l'API TMDB (fiche média). */
export const tmdbGet = tmdb;
export const tmdbImage = (path: string | null | undefined, size: string) => (path ? `${IMG}/${size}${path}` : null);
