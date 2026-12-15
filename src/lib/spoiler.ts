// Critiques « spoiler » (v1.0) : l'auteur coche « Contient des spoilers ». Un ami voit alors d'abord une alerte,
// sauf s'il en est déjà au même point : même épisode (saison comprise), chapitre, tome ou numéro que l'auteur au moment
// de la critique, saison finie pour une critique de saison, œuvre terminée pour le reste (film, jeu, critique de fin).
// Rien de secret : le texte part quand même vers le navigateur, l'alerte évite juste de le lire par mégarde.
import type { LibraryStatus, MediaType } from "./types";
import type { UserId } from "./user";

/** Où en était l'auteur : la ligne du journal (sa position) ou la saison critiquée. */
export interface SpoilerPoint {
  kind: "log" | "season";
  /** Ligne du journal : episode, chapter, volume, movie, complete, session… */
  logKind: string | null;
  season: number | null;
  episode: number | null;
  chapter: number | null;
  volume: number | null;
}

/** Où en est le lecteur sur la même œuvre (positions Omnilog = prochain épisode / chapitre à voir, tome en cours). */
export interface ViewerProgress {
  status: LibraryStatus;
  season: number | null;
  episode: number | null;
  chapter: number | null;
  volume: number | null;
  /** Nombre d'épisodes de chaque saison (critiques de saison). */
  seasonEpisodes: Map<number, number>;
}

/** Vrai si le lecteur a déjà vu / lu ce dont parle la critique. */
export function reached(point: SpoilerPoint, viewer: ViewerProgress | undefined, type: MediaType): boolean {
  if (!viewer) return false;
  if (viewer.status === "completed" || viewer.status === "played") return true;
  const season = viewer.season ?? 0;
  const episode = viewer.episode ?? 0;
  if (point.kind === "season") {
    if (point.season === null) return false;
    if (season > point.season) return true;
    // Dernière saison connue finie sans saison suivante : le prochain épisode dépasse le nombre d'épisodes.
    const count = viewer.seasonEpisodes.get(point.season);
    return season === point.season && count !== undefined && count > 0 && episode > count;
  }
  if (point.logKind === "episode" && point.episode !== null) {
    if (type === "tv" && point.season !== null) return season > point.season || (season === point.season && episode > point.episode);
    return episode > point.episode;
  }
  if (point.logKind === "chapter" && point.chapter !== null) return (viewer.chapter ?? 0) > point.chapter;
  if (point.logKind === "volume" && point.volume !== null) return (viewer.volume ?? 0) > point.volume;
  // Film, jeu, œuvre terminée, session… : il faut l'avoir terminée.
  return false;
}

/** Où en est `viewer` sur chacune de ces œuvres (celles qu'il n'a pas sont absentes). */
export async function viewerProgress(db: D1Database, viewer: UserId, mediaIds: number[], withSeasons = false): Promise<Map<number, ViewerProgress>> {
  const ids = [...new Set(mediaIds)];
  const out = new Map<number, ViewerProgress>();
  if (ids.length === 0) return out;
  const json = JSON.stringify(ids);
  const statements = [
    db
      .prepare(
        `SELECT media_id, list_status AS status, current_season, current_episode, current_chapter, current_volume
         FROM library_entries WHERE user_id = ? AND media_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(viewer, json),
  ];
  if (withSeasons) {
    statements.push(
      db.prepare("SELECT media_id, season_number, episode_count FROM media_seasons WHERE media_id IN (SELECT value FROM json_each(?))").bind(json),
    );
  }
  const [entries, seasons] = await db.batch<Record<string, number | string | null>>(statements);
  for (const row of entries.results) {
    out.set(Number(row.media_id), {
      status: row.status as LibraryStatus,
      season: row.current_season as number | null,
      episode: row.current_episode as number | null,
      chapter: row.current_chapter as number | null,
      volume: row.current_volume as number | null,
      seasonEpisodes: new Map(),
    });
  }
  for (const row of seasons?.results ?? []) out.get(Number(row.media_id))?.seasonEpisodes.set(Number(row.season_number), Number(row.episode_count));
  return out;
}

/**
 * Marque les critiques à cacher derrière l'alerte pour `viewer` : celles marquées « spoiler » sur une œuvre où il n'en
 * est pas encore là. `viewer` null : c'est toi (tes critiques ne te sont jamais cachées).
 */
export async function hideSpoilers<T>(
  db: D1Database,
  viewer: UserId | null,
  items: T[],
  read: (item: T) => { spoiler: boolean; review: string | null; mediaId: number; type: MediaType; point: SpoilerPoint } | null,
): Promise<Map<T, boolean>> {
  const marked = items.map((item) => [item, read(item)] as const).filter(([, info]) => info && info.spoiler && info.review);
  const hidden = new Map<T, boolean>();
  if (viewer === null || marked.length === 0) return hidden;
  const progress = await viewerProgress(
    db,
    viewer,
    marked.map(([, info]) => info!.mediaId),
    marked.some(([, info]) => info!.point.kind === "season"),
  );
  for (const [item, info] of marked) hidden.set(item, !reached(info!.point, progress.get(info!.mediaId), info!.type));
  return hidden;
}
