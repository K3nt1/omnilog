// Actions de la fiche : rafraîchir les infos depuis la source, retirer de la bibliothèque,
// « Ce n'est pas la bonne œuvre » (changer la correspondance en gardant le suivi), images proposées par la source.
import type { UserId } from "./user";
import { upsertMedia } from "./library";
import { getDetails } from "./sources";
import { comicCovers } from "./sources/comicvine";
import { igdbImage, igdbQuery } from "./sources/igdb";
import { malGet } from "./sources/mal";
import { tmdbGet, tmdbImage } from "./sources/tmdb";
import type { MediaType } from "./types";
import { tmdbToMal } from "./import/ranger-animes";
import { malIdsForTmdb } from "./anime-route";

/**
 * Relit l'œuvre chez sa source (titres, affiche, synopsis, nombre d'épisodes / chapitres / tomes, saisons, diffusion)
 * et met à jour le catalogue. Ton suivi et ton journal ne changent pas.
 * Manga : un MangaDex introuvable la dernière fois est recherché à nouveau.
 */
export async function refreshMedia(env: CloudflareEnv, type: MediaType, externalId: string): Promise<number> {
  const details = await getDetails(env, type, externalId);
  const mediaId = await upsertMedia(env.DB, details);
  await env.DB.prepare(
    `UPDATE media SET release_json = CASE WHEN release_json IS NULL THEN NULL ELSE json_remove(release_json, '$.checkedAt') END,
            external_links_json = CASE WHEN json_extract(external_links_json, '$.mangadex') = 'none'
                                       THEN json_remove(external_links_json, '$.mangadex') ELSE external_links_json END
     WHERE id = ?`,
  )
    .bind(mediaId)
    .run();
  return mediaId;
}

/** Retire une œuvre de la bibliothèque : son suivi, son journal et son focus partent avec (l'œuvre reste au catalogue). */
export async function removeEntry(db: D1Database, userId: UserId, entryId: number): Promise<boolean> {
  const result = await db.prepare("DELETE FROM library_entries WHERE id = ? AND user_id = ?").bind(entryId, userId).run();
  return (result.meta.changes ?? 0) > 0;
}

export class RematchError extends Error {}

/**
 * « Ce n'est pas la bonne œuvre » : l'entrée pointe désormais vers une autre œuvre du même type,
 * avec son statut, sa note, sa progression et son journal. Les correspondances d'import suivent,
 * pour qu'un nouvel import ne revienne pas à la mauvaise œuvre. Renvoie le nouvel identifiant (source).
 */
export async function rematchEntry(
  env: CloudflareEnv,
  userId: UserId,
  entryId: number,
  externalId: string,
  targetType?: MediaType,
): Promise<{ type: MediaType; externalId: string }> {
  const db = env.DB;
  const current = await db.prepare("SELECT media_type FROM library_entries WHERE id = ? AND user_id = ?").bind(entryId, userId).first<{ media_type: MediaType }>();
  if (current && targetType && targetType !== current.media_type) return changeEntryType(env, userId, entryId, targetType, externalId);
  const entry = await db
    .prepare(
      `SELECT l.media_id, l.media_type, m.external_links_json FROM library_entries l JOIN media m ON m.id = l.media_id
       WHERE l.id = ? AND l.user_id = ?`,
    )
    .bind(entryId, userId)
    .first<{ media_id: number; media_type: MediaType; external_links_json: string | null }>();
  if (!entry) throw new RematchError("Œuvre absente de ta bibliothèque.");
  const details = await getDetails(env, entry.media_type, externalId);
  const mediaId = await upsertMedia(db, details);
  if (mediaId === entry.media_id) return { type: entry.media_type, externalId: details.externalId };
  const taken = await db
    .prepare("SELECT 1 AS ok FROM library_entries WHERE user_id = ? AND media_id = ?")
    .bind(userId, mediaId)
    .first<{ ok: number }>();
  if (taken) throw new RematchError("Cette œuvre est déjà dans ta bibliothèque : retire d'abord l'une des deux.");
  await db.batch([
    db.prepare("UPDATE library_entries SET media_id = ? WHERE id = ?").bind(mediaId, entryId),
    db.prepare("UPDATE import_links SET media_id = ? WHERE media_id = ?").bind(mediaId, entry.media_id),
    // Liens d'import (fiche Letterboxd de l'entrée…) : ils décrivent ce que tu as vu, donc la bonne œuvre.
    db
      .prepare(
        `UPDATE media SET external_links_json = json_patch(COALESCE(?, '{}'), COALESCE(external_links_json, '{}'))
         WHERE id = ? AND ? IS NOT NULL`,
      )
      .bind(entry.external_links_json, mediaId, entry.external_links_json),
  ]);
  return { type: entry.media_type, externalId: details.externalId };
}

/** Unité de suivi de chaque type (journal) : épisode, film, chapitre, session de jeu. */
const UNIT: Record<MediaType, "episode" | "movie" | "chapter" | "session"> = {
  movie: "movie",
  tv: "episode",
  anime: "episode",
  manga: "chapter",
  comic: "chapter",
  game: "session",
};
/** Lignes de journal possibles pour chaque type. */
const KINDS: Record<MediaType, string[]> = {
  movie: ["movie"],
  tv: ["episode", "complete", "pause"],
  anime: ["episode", "complete", "pause"],
  manga: ["chapter", "volume", "complete", "pause"],
  comic: ["chapter", "complete", "pause"],
  game: ["session", "complete", "pause"],
};

interface EpisodeMap {
  mal: number;
  season: number;
  malFrom: number;
  malTo: number | null;
  tmdbFrom: number;
}

/** Épisode MAL (entrée, numéro) → épisode TMDB (saison, numéro), d'après la correspondance. */
export function malToTmdb(rows: EpisodeMap[], mal: number, episode: number | null): { season: number; episode: number } | null {
  if (episode === null) return null;
  const row = rows.find((r) => r.mal === mal && episode >= r.malFrom && (r.malTo === null || episode <= r.malTo));
  return row ? { season: row.season, episode: episode - row.malFrom + row.tmdbFrom } : null;
}

const code = (season: number | null, episode: number | null, chapter: number | null) =>
  episode !== null ? (season !== null ? `S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}` : `Épisode ${episode}`) : chapter !== null ? `Chapitre ${chapter}` : null;

/**
 * « Changer de type » (v1.2) : l'entrée passe sur une œuvre d'un autre type (anime → film, série → anime, manga → comic…).
 * Statut, note, critique, ❤, dates et journal suivent ; la progression et les épisodes du journal sont renumérotés
 * entre série TMDB et anime grâce à la correspondance MAL ↔ TMDB, sinon gardés quand les deux types se suivent pareil
 * (épisodes, chapitres), sinon remis à zéro (le numéro reste en note dans le journal). Ce qui n'a pas de sens dans le
 * nouveau type part : focus et nouveautés, plateformes (jeux), critiques de saison (séries), marque-pages.
 * Anime → film ou série TMDB : retenu (anime_optouts), pour ne plus être rangé dans Animes automatiquement.
 */
export async function changeEntryType(
  env: CloudflareEnv,
  userId: UserId,
  entryId: number,
  targetType: MediaType,
  externalId: string,
): Promise<{ type: MediaType; externalId: string }> {
  const db = env.DB;
  const entry = await db
    .prepare(
      `SELECT l.media_id, l.media_type, l.status, l.current_season, l.current_episode, l.current_chapter, l.current_volume,
              m.external_id, m.source, m.external_links_json
       FROM library_entries l JOIN media m ON m.id = l.media_id WHERE l.id = ? AND l.user_id = ?`,
    )
    .bind(entryId, userId)
    .first<{
      media_id: number;
      media_type: MediaType;
      status: string;
      current_season: number | null;
      current_episode: number | null;
      current_chapter: number | null;
      current_volume: number | null;
      external_id: string | null;
      source: string;
      external_links_json: string | null;
    }>();
  if (!entry) throw new RematchError("Œuvre absente de ta bibliothèque.");
  const from = entry.media_type;
  const details = await getDetails(env, targetType, externalId);
  const mediaId = await upsertMedia(db, details);
  const taken = await db.prepare("SELECT 1 AS ok FROM library_entries WHERE user_id = ? AND media_id = ?").bind(userId, mediaId).first<{ ok: number }>();
  if (taken) throw new RematchError("Cette œuvre est déjà dans ta bibliothèque : retire d'abord l'une des deux.");

  // Correspondance des épisodes entre la série TMDB et l'anime MAL concernés (série ↔ anime).
  let rows: EpisodeMap[] = [];
  const tmdbTv = from === "tv" ? entry.external_id : targetType === "tv" ? details.externalId : null;
  const malId = from === "anime" ? entry.external_id : targetType === "anime" ? details.externalId : null;
  if (tmdbTv && malId && ((from === "tv" && targetType === "anime") || (from === "anime" && targetType === "tv"))) {
    rows = (
      await db
        .prepare("SELECT mal_id, tmdb_season, mal_from, mal_to, tmdb_from FROM anime_episode_map WHERE tmdb_id = ? AND mal_id = ? AND tmdb_season > 0")
        .bind(Number(tmdbTv), Number(malId))
        .all<{ mal_id: number; tmdb_season: number; mal_from: number; mal_to: number | null; tmdb_from: number }>()
    ).results.map((r) => ({ mal: r.mal_id, season: r.tmdb_season, malFrom: r.mal_from, malTo: r.mal_to, tmdbFrom: r.tmdb_from }));
  }
  /** Épisode (saison, numéro) dans le nouveau type, ou null s'il ne se transpose pas. */
  const moveEpisode = (season: number | null, episode: number | null): { season: number | null; episode: number } | null => {
    if (episode === null) return null;
    if (from === "tv" && targetType === "anime") {
      const m = tmdbToMal(rows, season, episode);
      return m ? { season: null, episode: m.episode } : null;
    }
    if (from === "anime" && targetType === "tv") return malToTmdb(rows, Number(malId), episode);
    return UNIT[from] === "episode" && UNIT[targetType] === "episode" && from === targetType ? { season, episode } : null;
  };

  // Progression dans le nouveau type.
  const pos = moveEpisode(entry.current_season, entry.current_episode);
  const chapters = UNIT[from] === "chapter" && UNIT[targetType] === "chapter";
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE library_entries SET media_id = ?, media_type = ?, current_season = ?, current_episode = ?,
           current_chapter = ?, current_volume = ?, pause_seconds = NULL, pause_page = NULL, is_focus = 0,
           substatus = CASE WHEN ? = 'game' THEN substatus ELSE NULL END,
           mastered = CASE WHEN ? = 'game' THEN mastered ELSE 0 END,
           game_checkpoint = CASE WHEN ? = 'game' THEN game_checkpoint ELSE NULL END,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND user_id = ?`,
      )
      .bind(
        mediaId,
        targetType,
        targetType === "tv" ? (pos?.season ?? null) : null,
        UNIT[targetType] === "episode" ? (pos?.episode ?? null) : null,
        chapters ? entry.current_chapter : null,
        chapters && targetType === "manga" ? entry.current_volume : null,
        targetType,
        targetType,
        targetType,
        entryId,
        userId,
      ),
    db.prepare("DELETE FROM focus WHERE entry_id = ?").bind(entryId),
    db.prepare("DELETE FROM news WHERE entry_id = ?").bind(entryId),
  ];
  if (targetType !== "game") statements.push(db.prepare("DELETE FROM game_ownership WHERE entry_id = ?").bind(entryId));
  if (targetType !== "tv") statements.push(db.prepare("DELETE FROM season_reviews WHERE entry_id = ?").bind(entryId));

  // Journal : chaque ligne prend une forme possible dans le nouveau type.
  const { results: logs } = await db
    .prepare("SELECT id, kind, season, episode, chapter, note FROM progress_log WHERE entry_id = ?")
    .bind(entryId)
    .all<{ id: number; kind: string; season: number | null; episode: number | null; chapter: number | null; note: string | null }>();
  for (const log of logs) {
    if (log.kind === "pause") {
      statements.push(db.prepare("DELETE FROM progress_log WHERE id = ?").bind(log.id)); // marque-page : n'a plus de sens
      continue;
    }
    if (log.kind === "movie" || log.kind === "complete") {
      const kind = targetType === "movie" ? "movie" : "complete";
      if (kind !== log.kind) statements.push(db.prepare("UPDATE progress_log SET kind = ? WHERE id = ?").bind(kind, log.id));
      continue;
    }
    // Épisode, chapitre, tome, session.
    const unit = UNIT[targetType];
    const label = code(log.season, log.episode, log.chapter);
    if (unit === "episode" && log.kind === "episode") {
      const moved = moveEpisode(log.season, log.episode);
      statements.push(
        db
          .prepare("UPDATE progress_log SET season = ?, episode = ?, note = CASE WHEN ? THEN note ELSE COALESCE(note, ?) END WHERE id = ?")
          .bind(moved?.season ?? null, moved?.episode ?? null, moved ? 1 : 0, label, log.id),
      );
    } else if (KINDS[targetType].includes(log.kind) && from !== "movie") {
      continue; // chapitre → chapitre (manga ↔ comic), session → session
    } else {
      // Autre unité : la ligne devient l'unité du nouveau type ; un chapitre ↔ un épisode garde son numéro.
      const number = log.episode ?? (log.chapter !== null ? Math.floor(log.chapter) : null);
      statements.push(
        db
          .prepare(
            `UPDATE progress_log SET kind = ?, season = NULL, episode = ?, chapter = ?, volume = NULL, note = COALESCE(note, ?) WHERE id = ?`,
          )
          .bind(unit, unit === "episode" ? number : null, unit === "chapter" ? number : null, label, log.id),
      );
    }
  }

  statements.push(db.prepare("UPDATE import_links SET media_id = ? WHERE media_id = ?").bind(mediaId, entry.media_id));
  // Anime → film ou série TMDB : ce n'est pas un anime pour toi, plus de rangement automatique dans Animes.
  if (from === "anime" && (targetType === "movie" || targetType === "tv")) {
    statements.push(db.prepare("INSERT OR IGNORE INTO anime_optouts (user_id, tmdb_type, tmdb_id) VALUES (?, ?, ?)").bind(userId, targetType, Number(details.externalId)));
  }
  // Film ou série TMDB → anime : tu le ranges toi-même dans Animes, le choix contraire est oublié.
  if ((from === "movie" || from === "tv") && targetType === "anime" && entry.external_id) {
    statements.push(db.prepare("DELETE FROM anime_optouts WHERE user_id = ? AND tmdb_type = ? AND tmdb_id = ?").bind(userId, from, Number(entry.external_id)));
  }
  await db.batch(statements);
  return { type: targetType, externalId: details.externalId };
}

/**
 * Œuvres proposées en premier quand on change de type : la correspondance MAL ↔ TMDB (anime → son film ou sa série
 * TMDB, film ou série → ses entrées MAL). Identifiants chez la source du type cible.
 */
export async function typeSuggestions(db: D1Database, from: { type: MediaType; externalId: string | null }, target: MediaType): Promise<string[]> {
  if (!from.externalId || !/^\d+$/.test(from.externalId)) return [];
  const id = Number(from.externalId);
  if (from.type === "anime" && target === "movie") {
    return (await db.prepare("SELECT tmdb_id FROM anime_movie_map WHERE mal_id = ?").bind(id).all<{ tmdb_id: number }>()).results.map((r) => String(r.tmdb_id));
  }
  if (from.type === "anime" && target === "tv") {
    return (
      await db.prepare("SELECT DISTINCT tmdb_id FROM anime_episode_map WHERE mal_id = ? AND tmdb_season > 0").bind(id).all<{ tmdb_id: number }>()
    ).results.map((r) => String(r.tmdb_id));
  }
  if ((from.type === "movie" || from.type === "tv") && target === "anime") {
    const ids = await malIdsForTmdb(db, from.type, id);
    return ids.slice(0, 5).map(String);
  }
  return [];
}

export interface SourceImages {
  posters: string[];
  backdrops: string[];
}

interface TmdbImages {
  posters: { file_path: string }[];
  backdrops: { file_path: string }[];
}

/** Affiches et images de fond proposées par la source de l'œuvre (30 au plus de chaque). */
export async function sourceImages(env: CloudflareEnv, type: MediaType, externalId: string): Promise<SourceImages> {
  const id = Number(externalId);
  if (type === "movie" || type === "tv") {
    const data = await tmdbGet<TmdbImages>(env.TMDB_API_TOKEN, `/${type}/${id}/images`, { include_image_language: "fr,en,null" });
    return {
      posters: data.posters.slice(0, 30).map((p) => tmdbImage(p.file_path, "w500")!),
      backdrops: data.backdrops.slice(0, 30).map((b) => tmdbImage(b.file_path, "w1280")!),
    };
  }
  if (type === "anime" || type === "manga") {
    const data = await malGet<{ main_picture?: { large?: string; medium?: string }; pictures?: { large?: string; medium?: string }[] }>(
      env.MAL_CLIENT_ID,
      `/${type}/${id}`,
      { fields: "pictures" },
    );
    const all = [data.main_picture, ...(data.pictures ?? [])].map((p) => p?.large ?? p?.medium).filter((u): u is string => !!u);
    return { posters: [...new Set(all)].slice(0, 30), backdrops: [] };
  }
  if (type === "comic") {
    // Couvertures des numéros de la série (les 30 premiers).
    return { posters: await comicCovers(env, externalId), backdrops: [] };
  }
  const [game] = await igdbQuery<{ cover?: { image_id: string }; artworks?: { image_id: string }[]; screenshots?: { image_id: string }[] }[]>(
    env,
    "games",
    `fields cover.image_id, artworks.image_id, screenshots.image_id; where id = ${id};`,
  );
  return {
    posters: game?.cover ? [igdbImage(game.cover.image_id, "t_cover_big_2x")!] : [],
    backdrops: [...(game?.artworks ?? []), ...(game?.screenshots ?? [])].slice(0, 30).map((a) => igdbImage(a.image_id, "t_1080p")!),
  };
}

/**
 * Tâche programmée : relit chez leur source quelques films et jeux d'une watchlist / d'un backlog (tous comptes) qui ne sont pas
 * encore sortis (ou sans date), pour que les dates de « Sorties » suivent les reports. Une fois par semaine chacun ;
 * les jeux sans précision de date (ajoutés avant la v0.10) d'abord.
 */
export async function refreshUpcomingReleases(env: CloudflareEnv, limit = 2, now = Date.now()): Promise<number> {
  const today = new Date(now).toISOString().slice(0, 10);
  const stale = new Date(now - 7 * 86400_000).toISOString();
  const due = `(m.fetched_at IS NULL OR m.fetched_at < ? OR (m.type = 'game' AND json_extract(m.extra_json, '$.releasePrecision') IS NULL))`;
  // Œuvres datées dans le futur : index partiel idx_media_release_date (seules les sorties à venir sont lues).
  const dated = env.DB.prepare(
    `SELECT DISTINCT m.type, m.external_id, m.fetched_at,
            (m.type = 'game' AND json_extract(m.extra_json, '$.releasePrecision') IS NULL) AS missing
     FROM media m INDEXED BY idx_media_release_date JOIN library_entries l ON l.media_id = m.id
     WHERE m.release_date >= ? AND m.type IN ('movie', 'game') AND m.external_id IS NOT NULL AND m.source <> 'manual' AND ${due}
       AND l.status = 'planned'
     ORDER BY missing DESC, m.fetched_at
     LIMIT ?`,
  ).bind(today, stale, limit);
  // Sans date (à annoncer) : relire toute la watchlist / le backlog coûte cher, donc une fois par jour (4 h UTC).
  const undated = env.DB.prepare(
    `SELECT DISTINCT m.type, m.external_id, m.fetched_at, 0 AS missing
     FROM library_entries l JOIN media m ON m.id = l.media_id
     WHERE l.status = 'planned' AND m.type IN ('movie', 'game') AND m.external_id IS NOT NULL AND m.source <> 'manual'
       AND m.release_date IS NULL AND (m.fetched_at IS NULL OR m.fetched_at < ?)
     ORDER BY m.fetched_at
     LIMIT ?`,
  ).bind(stale, limit);
  const batches = await env.DB.batch<{ type: MediaType; external_id: string }>(new Date(now).getUTCHours() === 4 ? [dated, undated] : [dated]);
  const results = batches.flatMap((b) => b.results).slice(0, limit);
  let done = 0;
  for (const row of results) {
    try {
      await refreshMedia(env, row.type, row.external_id);
      done++;
    } catch (error) {
      console.error("Date de sortie non rafraîchie", row.type, row.external_id, error);
    }
  }
  return done;
}
