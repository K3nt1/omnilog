// « Ranger mes animes » (v1.1) : séries et films TMDB déjà dans ta bibliothèque qui sont des animes (présents dans la
// correspondance MAL ↔ TMDB, tables 0037 / 0038) déplacés dans Animes. Statut, note, critique, favori et journal
// suivent ; les épisodes vus sont renumérotés comme sur MyAnimeList ; l'ancienne entrée est supprimée.
import { animeMalIds } from "../anime-route";
import { upsertImportedEntry, upsertMedia } from "../library";
import { getMalDetails } from "../sources/mal";
import type { LibraryStatus } from "../types";
import type { UserId } from "../user";

export interface AnimeCandidate {
  entryId: number;
  type: "movie" | "tv";
  title: string;
  year: string | null;
  posterUrl: string | null;
  status: LibraryStatus;
  /** Nombre d'entrées MyAnimeList (saisons, parties) qu'elle donnera. */
  malCount: number;
}

/** Tes séries et films TMDB reconnus comme animes (présents dans la correspondance, et japonais). */
export async function listAnimeCandidates(env: CloudflareEnv, userId: UserId): Promise<AnimeCandidate[]> {
  const db = env.DB;
  const { results } = await db
    .prepare(
      `SELECT * FROM (
         SELECT l.id, l.media_type, l.status, m.title, m.release_date, m.poster_url, m.external_id,
           CASE l.media_type
             WHEN 'tv' THEN (SELECT COUNT(DISTINCT a.mal_id) FROM anime_episode_map a WHERE a.tmdb_id = CAST(m.external_id AS INTEGER) AND a.tmdb_season > 0)
             ELSE (SELECT COUNT(*) FROM anime_movie_map a WHERE a.tmdb_id = CAST(m.external_id AS INTEGER))
           END AS mal_count
         FROM library_entries l JOIN media m ON m.id = l.media_id
         WHERE l.user_id = ? AND m.source = 'tmdb' AND l.media_type IN ('tv', 'movie')
       ) WHERE mal_count > 0
       ORDER BY title COLLATE NOCASE`,
    )
    .bind(userId)
    .all<{
      id: number;
      media_type: "tv" | "movie";
      status: LibraryStatus;
      title: string;
      release_date: string | null;
      poster_url: string | null;
      external_id: string;
      mal_count: number;
    }>();
  // Japonais seulement : MyAnimeList référence aussi des donghua (Ne Zha…), qui restent en Films / Séries.
  const japanese = await Promise.all(results.map((r) => animeMalIds(env, r.media_type, r.external_id, userId).then((ids) => ids.length > 0).catch(() => false)));
  return results.filter((_, i) => japanese[i]).map((r) => ({
    entryId: r.id,
    type: r.media_type,
    title: r.title,
    year: r.release_date ? r.release_date.slice(0, 4) : null,
    posterUrl: r.poster_url,
    status: r.status,
    malCount: r.mal_count,
  }));
}

interface MapRow {
  mal: number;
  season: number;
  malFrom: number;
  malTo: number | null;
  tmdbFrom: number;
}

/** Épisode TMDB (saison, numéro) → épisode MAL (entrée, numéro), ou null (épisode spécial, hors correspondance). */
export function tmdbToMal(rows: MapRow[], season: number | null, episode: number | null): { mal: number; episode: number } | null {
  if (season === null || episode === null || season < 1) return null;
  for (const r of rows) {
    if (r.season !== season || episode < r.tmdbFrom) continue;
    const n = episode - r.tmdbFrom + r.malFrom;
    if (r.malTo === null || n <= r.malTo) return { mal: r.mal, episode: n };
  }
  return null;
}

interface Plan {
  mal: number;
  status: LibraryStatus;
  currentEpisode: number | null;
}

/**
 * Statut de chaque entrée MAL d'après l'entrée série : terminée → toutes terminées ; à voir → la première ;
 * en cours (en pause, abandonnée) → celles d'avant l'épisode en cours terminées, celle de l'épisode en cours au même
 * statut et au bon épisode ; celles d'après seulement si tu en as déjà vu des épisodes.
 */
export function planStatuses(
  malIds: number[],
  status: LibraryStatus,
  position: { mal: number; episode: number } | null,
  watched: Map<number, number>,
): Plan[] {
  if (malIds.length === 0) return [];
  if (status === "completed") return malIds.map((mal) => ({ mal, status, currentEpisode: null }));
  if (status === "planned" || status === "wishlist") return [{ mal: malIds[0], status: "planned", currentEpisode: null }];
  const k = position ? Math.max(0, malIds.indexOf(position.mal)) : 0;
  return malIds.flatMap((mal, i): Plan[] => {
    if (i < k) return [{ mal, status: "completed", currentEpisode: null }];
    if (i === k) return [{ mal, status, currentEpisode: position?.mal === mal ? position.episode : (watched.get(mal) ?? 0) + 1 }];
    const max = watched.get(mal);
    return max ? [{ mal, status: "in_progress", currentEpisode: max + 1 }] : [];
  });
}

/** Déplace une entrée série / film dans Animes. Renvoie le nombre d'entrées anime, ou null si rien à faire. */
export async function moveToAnime(env: CloudflareEnv, userId: UserId, entryId: number): Promise<{ title: string; entries: number } | null> {
  const db = env.DB;
  const entry = await db
    .prepare(
      `SELECT l.id, l.media_id, l.media_type, l.status, l.rating, l.review, l.is_favorite, l.started_at, l.completed_at, l.created_at,
              l.current_season, l.current_episode, m.external_id, m.title
       FROM library_entries l JOIN media m ON m.id = l.media_id
       WHERE l.id = ? AND l.user_id = ? AND m.source = 'tmdb' AND l.media_type IN ('tv', 'movie')`,
    )
    .bind(entryId, userId)
    .first<{
      id: number;
      media_id: number;
      media_type: "tv" | "movie";
      status: LibraryStatus;
      rating: number | null;
      review: string | null;
      is_favorite: number;
      started_at: string | null;
      completed_at: string | null;
      created_at: string;
      current_season: number | null;
      current_episode: number | null;
      external_id: string;
      title: string;
    }>();
  if (!entry) return null;
  const malIds = await animeMalIds(env, entry.media_type, entry.external_id, userId);
  if (malIds.length === 0) return null;

  const rows: MapRow[] =
    entry.media_type === "tv"
      ? (
          await db
            .prepare("SELECT mal_id, tmdb_season, mal_from, mal_to, tmdb_from FROM anime_episode_map WHERE tmdb_id = ? AND tmdb_season > 0 ORDER BY tmdb_season, tmdb_from")
            .bind(Number(entry.external_id))
            .all<{ mal_id: number; tmdb_season: number; mal_from: number; mal_to: number | null; tmdb_from: number }>()
        ).results.map((r) => ({ mal: r.mal_id, season: r.tmdb_season, malFrom: r.mal_from, malTo: r.mal_to, tmdbFrom: r.tmdb_from }))
      : [];
  const { results: logs } = await db
    .prepare("SELECT id, kind, season, episode, note FROM progress_log WHERE entry_id = ?")
    .bind(entry.id)
    .all<{ id: number; kind: string; season: number | null; episode: number | null; note: string | null }>();
  const mapped = new Map(logs.map((l) => [l.id, l.kind === "episode" ? tmdbToMal(rows, l.season, l.episode) : null]));
  const watched = new Map<number, number>();
  for (const m of mapped.values()) if (m) watched.set(m.mal, Math.max(watched.get(m.mal) ?? 0, m.episode));

  const position = entry.media_type === "tv" ? tmdbToMal(rows, entry.current_season, entry.current_episode) : null;
  const plans = planStatuses(malIds, entry.status, position, watched);
  // Épisodes vus d'une entrée MAL qu'on ne crée pas : elle est créée quand même (en cours), rien ne se perd.
  for (const mal of watched.keys()) {
    if (!plans.some((p) => p.mal === mal)) plans.push({ mal, status: "in_progress", currentEpisode: (watched.get(mal) ?? 0) + 1 });
  }
  plans.sort((a, b) => malIds.indexOf(a.mal) - malIds.indexOf(b.mal));

  // Entrées anime (une entrée MAL déjà dans ta bibliothèque garde son statut : seul le journal la rejoint).
  const created = new Map<number, number>();
  const fresh: number[] = [];
  for (const [i, p] of plans.entries()) {
    const details = await getMalDetails(env.MAL_CLIENT_ID, "anime", String(p.mal));
    const mediaId = await upsertMedia(db, details);
    const existing = await db.prepare("SELECT id FROM library_entries WHERE user_id = ? AND media_id = ?").bind(userId, mediaId).first<{ id: number }>();
    if (existing) {
      created.set(p.mal, existing.id);
      continue;
    }
    const first = i === 0;
    const id = await upsertImportedEntry(db, userId, mediaId, "anime", {
      status: p.status,
      rating: first ? entry.rating : null,
      review: first ? entry.review : null,
      isFavorite: first && entry.is_favorite === 1,
      currentEpisode: p.currentEpisode,
      currentChapter: null,
      startedAt: first ? entry.started_at : null,
      completedAt: p.status === "completed" ? entry.completed_at : null,
      addedAt: entry.created_at.slice(0, 10),
    });
    created.set(p.mal, id);
    fresh.push(id);
  }
  const firstEntry = created.get(plans[0].mal)!;
  const wasImported = (await db.prepare("SELECT imported FROM library_entries WHERE id = ?").bind(entry.id).first<{ imported: number }>())?.imported === 1;
  if (!wasImported && fresh.length > 0) {
    // Entrée créée dans Omnilog (pas importée) : les nouvelles entrées anime ne sont pas marquées « importées » non plus.
    await db.prepare(`UPDATE library_entries SET imported = 0 WHERE id IN (${fresh.map(() => "?").join(",")}) AND user_id = ?`).bind(...fresh, userId).run();
  }

  // Journal : les épisodes reconnus rejoignent leur entrée MAL, renumérotés ; le reste (épisodes spéciaux, épisodes
  // sans numéro, visionnages d'un film) rejoint la première entrée. Les marque-pages (pauses) ne sont pas repris.
  const statements: D1PreparedStatement[] = [];
  for (const log of logs) {
    const m = mapped.get(log.id);
    if (log.kind === "pause") continue;
    if (m) {
      statements.push(db.prepare("UPDATE OR IGNORE progress_log SET entry_id = ?, season = NULL, episode = ? WHERE id = ?").bind(created.get(m.mal)!, m.episode, log.id));
    } else if (log.kind === "episode") {
      const code = log.season !== null && log.episode !== null ? `S${String(log.season).padStart(2, "0")}E${String(log.episode).padStart(2, "0")}` : null;
      statements.push(
        db.prepare("UPDATE OR IGNORE progress_log SET entry_id = ?, season = NULL, episode = NULL, note = COALESCE(note, ?) WHERE id = ?").bind(firstEntry, code, log.id),
      );
    } else {
      statements.push(db.prepare("UPDATE OR IGNORE progress_log SET entry_id = ?, kind = CASE kind WHEN 'movie' THEN 'complete' ELSE kind END WHERE id = ?").bind(firstEntry, log.id));
    }
  }
  // Notes de saison : reprises sur l'entrée MAL de la saison si elle n'a pas encore de note.
  const { results: seasons } = await db.prepare("SELECT season, rating, review FROM season_reviews WHERE entry_id = ? ORDER BY logged_at").bind(entry.id).all<{ season: number; rating: number | null; review: string | null }>();
  for (const s of seasons) {
    const mal = rows.find((r) => r.season === s.season)?.mal;
    const target = mal !== undefined ? created.get(mal) : undefined;
    if (target !== undefined) {
      statements.push(
        db.prepare("UPDATE library_entries SET rating = COALESCE(rating, ?), review = COALESCE(review, ?) WHERE id = ? AND user_id = ?").bind(s.rating, s.review, target, userId),
      );
    }
  }
  // Une relance de l'import JustWatch / Letterboxd retombe sur l'anime, pas sur l'ancienne fiche.
  const firstMedia = await db.prepare("SELECT media_id FROM library_entries WHERE id = ?").bind(firstEntry).first<{ media_id: number }>();
  if (firstMedia) {
    statements.push(db.prepare("UPDATE import_links SET media_id = ? WHERE media_id = ? AND source IN ('justwatch', 'letterboxd')").bind(firstMedia.media_id, entry.media_id));
  }
  statements.push(db.prepare("DELETE FROM library_entries WHERE id = ? AND user_id = ?").bind(entry.id, userId));
  await db.batch(statements);
  return { title: entry.title, entries: created.size };
}
