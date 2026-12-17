// Épisodes d'un anime (v1.1) : TMDB (titres français, images, résumés) grâce à la correspondance MAL → TMDB
// (table anime_episode_map, migration 0037), Jikan pour les mentions filler / récap et pour les animes absents de la table.
// Les épisodes sont numérotés comme sur MyAnimeList (1, 2, 3… dans l'entrée), comme tes visionnages d'anime.
import type { EpisodeLog } from "../entry";
import { jikanEpisodes, JIKAN_PAGE_SIZE, type JikanEpisode } from "../sources/jikan";
import { tmdbGet } from "../sources/tmdb";
import { getTmdbSeason } from "./tmdb";
import type { SeasonEpisodeResponse } from "./types";

/** Au-delà, un bloc est découpé en blocs de 100 épisodes. */
export const BLOCK_SIZE = 100;

export interface MapRow {
  tmdbId: number;
  season: number;
  malFrom: number;
  malTo: number | null;
  tmdbFrom: number;
}

/** Bloc d'épisodes (MAL from..to) : une saison TMDB, ou une page Jikan. */
export interface AnimeBlock {
  from: number;
  /** null : jusqu'au dernier épisode connu (anime en cours). */
  to: number | null;
  label: string | null;
  tmdb: { id: number; season: number; offset: number } | null;
}

export interface AnimeEpisode extends SeasonEpisodeResponse {
  filler: boolean;
  recap: boolean;
}

export async function getMapRows(db: D1Database, malId: number): Promise<MapRow[]> {
  const { results } = await db
    .prepare("SELECT tmdb_id, tmdb_season, mal_from, mal_to, tmdb_from FROM anime_episode_map WHERE mal_id = ? ORDER BY mal_from, tmdb_season")
    .bind(malId)
    .all<{ tmdb_id: number; tmdb_season: number; mal_from: number; mal_to: number | null; tmdb_from: number }>();
  return results.map((r) => ({ tmdbId: r.tmdb_id, season: r.tmdb_season, malFrom: r.mal_from, malTo: r.mal_to, tmdbFrom: r.tmdb_from }));
}

const overlaps = (a: MapRow, b: MapRow) => a.malFrom <= (b.malTo ?? Infinity) && b.malFrom <= (a.malTo ?? Infinity);
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

/**
 * Garde une seule ligne quand plusieurs couvrent les mêmes épisodes MAL (TMDB a parfois deux découpages, ex. Jujutsu
 * Kaisen 2 : S1E25–47 ou S2E1–23) : celle dont le premier épisode TMDB est sorti au plus près du début de l'anime.
 * `airDateOf` donne la date de diffusion d'un épisode TMDB (null si inconnue).
 */
export async function pickRows(
  rows: MapRow[],
  malStart: string | null,
  airDateOf: (row: MapRow) => Promise<string | null>,
): Promise<MapRow[]> {
  const kept: MapRow[] = [];
  for (const row of rows) {
    const rivals = rows.filter((r) => r !== row && overlaps(r, row));
    if (rivals.length === 0) {
      kept.push(row);
      continue;
    }
    if (kept.some((k) => overlaps(k, row))) continue; // déjà tranché
    const group = [row, ...rivals];
    if (!malStart) {
      kept.push(row);
      continue;
    }
    const scored = await Promise.all(
      group.map(async (r) => {
        const date = await airDateOf(r).catch(() => null);
        return { r, score: date ? days(date, malStart) : Infinity };
      }),
    );
    scored.sort((a, b) => a.score - b.score);
    kept.push(scored[0].r);
  }
  return kept.sort((a, b) => a.malFrom - b.malFrom);
}

const GENERIC = /^(saison|season) \d+$/i;
const range = (from: number, to: number | null) => (to === null ? `épisodes ${from} et suivants` : from === to ? `épisode ${from}` : `épisodes ${from} à ${to}`);

/** Découpe en blocs de 100 au plus (un long bloc TMDB, une page Jikan). */
function split(block: AnimeBlock, total: number | null): AnimeBlock[] {
  const end = block.to ?? total;
  if (end === null || end - block.from + 1 <= BLOCK_SIZE) return [block];
  const out: AnimeBlock[] = [];
  for (let from = block.from; from <= end; from += BLOCK_SIZE) {
    const last = from + BLOCK_SIZE - 1 >= end;
    out.push({ ...block, from, to: last ? block.to : from + BLOCK_SIZE - 1 });
  }
  return out;
}

/**
 * Blocs d'épisodes d'un anime : les lignes de correspondance retenues (une par saison TMDB), les trous comblés par Jikan,
 * le tout découpé en blocs de 100 au plus. `seasonNames` : noms TMDB des saisons (« Arc d'East Blue »…).
 * Sans correspondance : des blocs Jikan de 100 épisodes (`total`, ou le nombre de pages Jikan s'il est inconnu).
 */
export function buildBlocks(rows: MapRow[], total: number | null, seasonNames: Map<number, string>, jikanPages: number | null): AnimeBlock[] {
  const blocks: AnimeBlock[] = [];
  let next = 1;
  const gap = (to: number | null) => {
    if (to !== null && to < next) return;
    blocks.push({ from: next, to, label: null, tmdb: null });
  };
  for (const r of rows) {
    if (r.malFrom > next) gap(r.malFrom - 1);
    if (total !== null && r.malFrom > total) break;
    const to = r.malTo === null ? null : total !== null ? Math.min(r.malTo, total) : r.malTo;
    const name = seasonNames.get(r.season);
    blocks.push({
      from: r.malFrom,
      to,
      label: name && !GENERIC.test(name) ? name : null,
      tmdb: { id: r.tmdbId, season: r.season, offset: r.tmdbFrom - r.malFrom },
    });
    next = to === null ? Infinity : to + 1;
  }
  if (rows.length === 0) {
    const end = total ?? (jikanPages ? jikanPages * JIKAN_PAGE_SIZE : null);
    if (end === null) return [{ from: 1, to: null, label: null, tmdb: null }];
    gap(end);
  } else if (next !== Infinity && total !== null && next <= total) {
    gap(total);
  }
  const all = blocks.flatMap((b) => split(b, total));
  return all.map((b) => ({ ...b, label: all.length > 1 ? [b.label, range(b.from, b.to)].filter(Boolean).join(" · ") : b.label }));
}

/** Épisodes d'une page Jikan couvrant `from..to` (pages de 100). */
async function jikanRange(db: D1Database, malId: number, from: number, to: number | null): Promise<JikanEpisode[]> {
  const first = Math.ceil(from / JIKAN_PAGE_SIZE);
  const head = await jikanEpisodes(db, malId, first);
  const lastPage = to === null ? head.lastPage : Math.min(head.lastPage, Math.ceil(to / JIKAN_PAGE_SIZE));
  const rest = [];
  for (let p = first + 1; p <= lastPage; p++) rest.push(await jikanEpisodes(db, malId, p)); // à la suite : limite de Jikan
  return [head, ...rest].flatMap((p) => p.episodes).filter((e) => e.number >= from && (to === null || e.number <= to));
}

/** Épisodes d'un bloc, avec filler / récap (Jikan, best effort quand TMDB fournit le reste). */
export async function blockEpisodes(
  db: D1Database,
  token: string,
  malId: number,
  block: AnimeBlock,
): Promise<Omit<AnimeEpisode, "watched">[]> {
  if (!block.tmdb) {
    const list = await jikanRange(db, malId, block.from, block.to);
    return list.map((e) => ({
      number: e.number,
      name: e.title ?? `Épisode ${e.number}`,
      overview: null,
      stillUrl: null,
      airDate: e.airDate,
      runtimeMinutes: null,
      filler: e.filler,
      recap: e.recap,
    }));
  }
  const { id, season, offset } = block.tmdb;
  const [tmdb, flags] = await Promise.all([
    getTmdbSeason(token, String(id), season),
    jikanRange(db, malId, block.from, block.to).catch(() => [] as JikanEpisode[]),
  ]);
  const byNumber = new Map(flags.map((e) => [e.number, e]));
  return tmdb
    .map((e) => ({ e, number: e.number - offset }))
    .filter(({ number }) => number >= block.from && (block.to === null || number <= block.to))
    .map(({ e, number }) => ({
      number,
      name: e.name,
      overview: e.overview,
      stillUrl: e.stillUrl,
      airDate: e.airDate,
      runtimeMinutes: e.runtimeMinutes,
      filler: byNumber.get(number)?.filler ?? false,
      recap: byNumber.get(number)?.recap ?? false,
    }));
}

/** Tes visionnages d'anime (journal, kind « episode », numérotés comme sur MAL) associés aux épisodes. */
export function matchAnimeEpisodes(episodes: Omit<AnimeEpisode, "watched">[], logs: EpisodeLog[]): AnimeEpisode[] {
  return episodes.map((e) => {
    const matches = logs.filter((l) => l.episode === e.number).sort((a, b) => b.at.localeCompare(a.at));
    const last = matches[0];
    const reviewed = last?.review ? last : matches.find((m) => m.review);
    return {
      ...e,
      watched: last
        ? {
            logId: last.id,
            at: last.at,
            undated: last.undated === 1,
            rating: last.rating,
            review: reviewed?.review ?? null,
            spoiler: reviewed?.review_spoiler === 1,
            count: matches.length,
          }
        : null,
    };
  });
}

interface TmdbShow {
  seasons: { season_number: number; name: string }[];
}

/** Tout ce qu'il faut pour lister les blocs d'un anime (correspondance, noms des saisons TMDB, pages Jikan). */
export async function animeBlocks(
  db: D1Database,
  token: string,
  malId: number,
  malStart: string | null,
  total: number | null,
): Promise<AnimeBlock[]> {
  const rows = await pickRows(await getMapRows(db, malId), malStart, async (r) => {
    const episodes = await getTmdbSeason(token, String(r.tmdbId), r.season);
    return episodes.find((e) => e.number === r.tmdbFrom)?.airDate ?? null;
  });
  let names = new Map<number, string>();
  let jikanPages: number | null = null;
  if (rows.length > 0) {
    const show = await tmdbGet<TmdbShow>(token, `/tv/${rows[0].tmdbId}`).catch(() => null);
    names = new Map((show?.seasons ?? []).map((s) => [s.season_number, s.name]));
  } else if (total === null) {
    jikanPages = (await jikanEpisodes(db, malId, 1).catch(() => null))?.lastPage ?? null;
  }
  return buildBlocks(rows, total, names, jikanPages);
}

/** Tes visionnages d'un anime MAL. */
export async function getAnimeEpisodeLogs(db: D1Database, userId: number, malId: number): Promise<EpisodeLog[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.season, p.episode, p.note, p.logged_at AS at, p.rating, p.review, p.review_spoiler, p.undated
       FROM progress_log p JOIN library_entries l ON l.id = p.entry_id JOIN media m ON m.id = l.media_id
       WHERE l.user_id = ? AND m.type = 'anime' AND m.source = 'mal' AND m.external_id = ? AND p.kind = 'episode' AND p.episode IS NOT NULL
       ORDER BY p.logged_at DESC`,
    )
    .bind(userId, String(malId))
    .all<EpisodeLog>();
  return results;
}
