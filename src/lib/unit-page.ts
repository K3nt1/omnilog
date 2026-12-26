// Pages d'un épisode (série, anime) et d'un numéro de comic (v1.3) : tes visionnages / lectures et ceux de tes amis.
import { friendIds } from "./friends";
import { parsePrivacy } from "./friends-shared";
import { reached, viewerProgress } from "./spoiler";
import type { MediaType } from "./types";
import type { UserId } from "./user";

/** Un épisode (saison null pour un anime, numéroté comme sur MyAnimeList) ou un numéro de comic. */
export type Unit = { kind: "episode"; season: number | null; episode: number } | { kind: "chapter"; chapter: number };

/** Une ligne de ton journal pour cet épisode / ce numéro. */
export interface UnitLog {
  id: number;
  at: string;
  undated: boolean;
  rating: number | null;
  review: string | null;
}

/** Note et critique d'un ami (sa ligne la plus récente qui en a une), selon ce qu'il partage. */
export interface FriendUnitReview {
  username: string;
  /** null : vu sans date. */
  at: string | null;
  rating: number | null;
  review: string | null;
  /** Critique « spoiler » cachée derrière l'alerte (tu n'en es pas encore là). */
  spoiler: boolean;
}

const SOURCE: Partial<Record<MediaType, string>> = { tv: "tmdb", anime: "mal", comic: "comicvine" };

function unitWhere(unit: Unit): { sql: string; params: number[] } {
  if (unit.kind === "chapter") return { sql: "p.kind = 'chapter' AND p.chapter = ?", params: [unit.chapter] };
  if (unit.season === null) return { sql: "p.kind = 'episode' AND p.episode = ?", params: [unit.episode] };
  return { sql: "p.kind = 'episode' AND p.season = ? AND p.episode = ?", params: [unit.season, unit.episode] };
}

/** Tes lignes de journal pour cet épisode / ce numéro, de la plus récente à la plus ancienne. */
export async function myUnitLogs(db: D1Database, userId: UserId, type: MediaType, externalId: string, unit: Unit): Promise<UnitLog[]> {
  const where = unitWhere(unit);
  const { results } = await db
    .prepare(
      `SELECT p.id, p.logged_at AS at, p.undated, p.rating, p.review
       FROM progress_log p JOIN library_entries l ON l.id = p.entry_id JOIN media m ON m.id = l.media_id
       WHERE l.user_id = ? AND m.type = ? AND m.source = ? AND m.external_id = ? AND ${where.sql}
       ORDER BY p.logged_at DESC, p.id DESC`,
    )
    .bind(userId, type, SOURCE[type] ?? "", externalId, ...where.params)
    .all<{ id: number; at: string; undated: number; rating: number | null; review: string | null }>();
  return results.map((r) => ({ id: r.id, at: r.at, undated: r.undated === 1, rating: r.rating, review: r.review || null }));
}

/**
 * Notes et critiques de tes amis sur cet épisode / ce numéro : œuvres non masquées, selon ce que chacun partage
 * (notes, critiques). Une critique « spoiler » reste derrière l'alerte si tu n'en es pas encore là.
 */
export async function friendsOnUnit(db: D1Database, me: UserId, type: MediaType, externalId: string, unit: Unit): Promise<FriendUnitReview[]> {
  const ids = await friendIds(db, me);
  if (ids.length === 0) return [];
  const where = unitWhere(unit);
  const { results } = await db
    .prepare(
      `SELECT u.username, u.privacy_json, m.id AS media_id, p.logged_at AS at, p.undated, p.rating, p.review, p.review_spoiler,
              p.kind, p.season, p.episode, p.chapter
       FROM progress_log p JOIN library_entries l ON l.id = p.entry_id JOIN media m ON m.id = l.media_id JOIN users u ON u.id = l.user_id
       WHERE m.type = ? AND m.source = ? AND m.external_id = ? AND l.hidden_from_friends = 0 AND u.username IS NOT NULL
         AND l.user_id IN (SELECT value FROM json_each(?)) AND ${where.sql}
         AND (p.rating IS NOT NULL OR (p.review IS NOT NULL AND p.review <> ''))
       ORDER BY p.logged_at DESC, p.id DESC`,
    )
    .bind(type, SOURCE[type] ?? "", externalId, JSON.stringify(ids), ...where.params)
    .all<{
      username: string;
      privacy_json: string | null;
      media_id: number;
      at: string;
      undated: number;
      rating: number | null;
      review: string | null;
      review_spoiler: number;
      kind: string;
      season: number | null;
      episode: number | null;
      chapter: number | null;
    }>();
  if (results.length === 0) return [];
  const mine = (await viewerProgress(db, me, [results[0].media_id], true)).get(results[0].media_id);
  // Tu as déjà vu / lu cet épisode : rien à cacher.
  const seen = (await myUnitLogs(db, me, type, externalId, unit)).length > 0;
  const out: FriendUnitReview[] = [];
  for (const row of results) {
    if (out.some((f) => f.username === row.username)) continue;
    const privacy = parsePrivacy(row.privacy_json);
    const rating = privacy.ratings ? row.rating : null;
    const review = privacy.reviews && row.review ? row.review : null;
    if (rating === null && review === null) continue;
    const spoiler =
      review !== null &&
      row.review_spoiler === 1 &&
      !seen &&
      !reached({ kind: "log", logKind: row.kind, season: row.season, episode: row.episode, chapter: row.chapter, volume: null }, mine, type);
    out.push({ username: row.username, at: row.undated === 1 ? null : row.at, rating, review, spoiler });
  }
  return out;
}
