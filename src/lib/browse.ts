// Lecture de la bibliothèque : grille filtrée et paginée, compteurs, pages par type.
// Uniquement des lectures : aucune écriture D1.
import { getOwnedFacets, ownedCondition, type OwnedFacet } from "./ownership";
import { getPlayedOnFacets, playedOnCondition } from "./played-on";
import { cachedVersioned, getVersions, type DataVersions } from "./data-version";
import type { UserId } from "./user";
import { groupGenres, rawGenresFor } from "./genres";
import { normalizeSearch } from "./search-text";
import {
  type Facet,
  type LibraryCard,
  type LibraryQuery,
  type SortKey,
} from "./browse-shared";
import { displayRelease, parseRelease } from "./release-shared";
import { LIBRARY_STATUSES, MEDIA_TYPES, type LibraryStatus, type MediaType } from "./types";

export * from "./browse-shared";

export const PAGE_SIZE = 60;
/** Nombre d'affiches par rangée sur les pages par type. */
export const ROW_SIZE = 14;

interface CardRow {
  follows_series?: number;
  /** Comics : numéros lus, « 1,2,8 » (GROUP_CONCAT). */
  read_issues?: string | null;
  entry_id: number;
  media_id: number;
  type: MediaType;
  external_id: string | null;
  title: string;
  original_title: string | null;
  release_date: string | null;
  poster_url: string | null;
  status: LibraryStatus;
  mastered: number;
  wishlisted: number | null;
  is_focus: number;
  is_favorite: number;
  rating: number | null;
  current_season: number | null;
  current_episode: number | null;
  current_chapter: number | null;
  current_volume: number | null;
  pause_seconds: number | null;
  pause_page: number | null;
  total_episodes: number | null;
  total_chapters: number | null;
  runtime_minutes: number | null;
  is_ongoing: number;
  drawn_at: string | null;
  game_checkpoint: string | null;
  playtime_minutes: number | null;
  sessions_count: number;
  release_json: string | null;
  sort_value?: string | number | null;
}

const CARD_COLUMNS = `
  l.id AS entry_id, m.id AS media_id, m.type, m.external_id, m.title, m.original_title, m.release_date,
  COALESCE(l.custom_poster_url, m.poster_url) AS poster_url,
  l.list_status AS status, l.mastered, l.wishlisted, EXISTS (SELECT 1 FROM focus f WHERE f.entry_id = l.id) AS is_focus, l.is_favorite, l.rating,
  l.current_season, l.current_episode, l.current_chapter, l.current_volume, l.pause_seconds, l.pause_page,
  m.total_episodes, m.total_chapters, m.runtime_minutes, m.is_ongoing,
  l.drawn_at, l.game_checkpoint, l.playtime_minutes, l.sessions_count, m.release_json,
  l.follows_series,
  CASE WHEN m.type = 'comic' THEN (
    SELECT GROUP_CONCAT(chapter) FROM (
      SELECT DISTINCT p.chapter FROM progress_log p
      WHERE p.entry_id = l.id AND p.kind = 'chapter' AND p.chapter IS NOT NULL ORDER BY p.chapter LIMIT 2000
    )
  ) END AS read_issues`;

function toCard(row: CardRow): LibraryCard {
  return {
    entryId: row.entry_id,
    mediaId: row.media_id,
    type: row.type,
    externalId: row.external_id,
    title: row.title,
    originalTitle: row.original_title,
    releaseDate: row.release_date,
    posterUrl: row.poster_url,
    status: row.status,
    mastered: row.mastered === 1,
    wishlisted: row.wishlisted === 1,
    isFocus: row.is_focus === 1,
    isFavorite: row.is_favorite === 1,
    rating: row.rating,
    currentSeason: row.current_season,
    currentEpisode: row.current_episode,
    currentChapter: row.current_chapter,
    followsSeries: row.follows_series !== 0,
    readIssues: row.type === "comic" ? (row.read_issues ? row.read_issues.split(",").map(Number).filter(Number.isFinite) : []) : null,
    currentVolume: row.current_volume,
    pauseSeconds: row.pause_seconds,
    pausePage: row.pause_page,
    totalEpisodes: row.total_episodes,
    totalChapters: row.total_chapters,
    runtimeMinutes: row.runtime_minutes,
    isOngoing: row.is_ongoing === 1,
    sortValue: row.sort_value ?? null,
    drawnAt: row.drawn_at,
    gameCheckpoint: row.game_checkpoint,
    playtimeMinutes: row.playtime_minutes,
    sessionsCount: row.sessions_count,
    release: row.is_ongoing === 1 ? displayRelease(parseRelease(row.release_json)) : null,
  };
}

/**
 * Dernière activité : dernier visionnage du journal, sinon date de fin, de début, puis d'ajout.
 * (updated_at ne convient pas : chaque relance d'import le remet à jour.)
 */
const LAST_ACTIVITY = `COALESCE(
  (SELECT MAX(p.logged_at) FROM progress_log p WHERE p.entry_id = l.id),
  l.completed_at, l.started_at, l.created_at)`;

/** Nombre de fois où l'œuvre a été vue / lue / jouée en entier (film vu, série / anime / manga / jeu terminé). */
const COMPLETIONS = `(SELECT COUNT(*) FROM progress_log p WHERE p.entry_id = l.id AND p.kind IN ('movie', 'complete'))`;

/** « Durée » selon le type : minutes (film, jeu), épisodes (série, anime), chapitres sinon tomes (manga), numéros (comic). */
const DURATION = `CASE m.type
  WHEN 'movie' THEN m.runtime_minutes
  WHEN 'game' THEN m.runtime_minutes
  WHEN 'manga' THEN COALESCE(m.total_chapters, m.total_volumes)
  WHEN 'comic' THEN m.total_chapters
  ELSE m.total_episodes END`;

const SORT_SQL: Record<SortKey, string> = {
  activite: LAST_ACTIVITY,
  ajout: "l.created_at",
  note: "l.rating",
  titre: "m.title COLLATE NOCASE",
  sortie: "m.release_date",
  fin: "l.completed_at",
  duree: DURATION,
  visionnages: COMPLETIONS,
};

interface Where {
  sql: string;
  params: unknown[];
}

/** Lignes du journal datées qui comptent comme visionnage / lecture / partie (pas les pauses). */
const DATED_LOG = "p.undated = 0 AND p.kind <> 'pause'";

type FacetKey = "type" | "status" | "genre" | "year" | "watchYear" | "tag" | "platform";

/** Conditions SQL des filtres ; `skip` retire un filtre (pour les compteurs de ce filtre). */
function buildWhere(q: LibraryQuery, userId: UserId, skip?: FacetKey): Where {
  const clauses = ["l.user_id = ?"];
  const params: unknown[] = [userId];
  if (q.type && skip !== "type") {
    clauses.push(q.withAnime ? "l.media_type IN (?, 'anime')" : "l.media_type = ?");
    params.push(q.type);
  }
  if (q.status && skip !== "status") {
    // « Envies » : aussi les jeux d'un autre statut cochés « aussi dans mes envies » (démo jouée, pas achetée…).
    clauses.push(q.status === "wishlist" ? "(l.list_status = ? OR l.wishlisted = 1)" : "l.list_status = ?");
    params.push(q.status);
  }
  if (q.favorite) clauses.push("l.is_favorite = 1");
  if (q.genre && skip !== "genre") {
    const raws = rawGenresFor(q.genre);
    clauses.push(
      `EXISTS (SELECT 1 FROM json_each(m.extra_json, '$.genres') g WHERE g.value IN (${raws.map(() => "?").join(", ")}))`,
    );
    params.push(...raws);
  }
  if (q.decade && skip !== "year") {
    if (q.year) {
      clauses.push("substr(m.release_date, 1, 4) = ?");
      params.push(String(q.year));
    } else {
      clauses.push("substr(m.release_date, 1, 3) = ?");
      params.push(String(q.decade).slice(0, 3));
    }
  }
  if (q.watchYear && skip !== "watchYear") {
    clauses.push(
      `(EXISTS (SELECT 1 FROM progress_log p WHERE p.entry_id = l.id AND ${DATED_LOG} AND substr(p.logged_at, 1, 4) = ?)
        OR substr(l.completed_at, 1, 4) = ?)`,
    );
    params.push(String(q.watchYear), String(q.watchYear));
  }
  if (q.ongoing) clauses.push("m.is_ongoing = 1");
  if (q.withReview) {
    clauses.push("(l.review IS NOT NULL OR EXISTS (SELECT 1 FROM progress_log p WHERE p.entry_id = l.id AND p.review IS NOT NULL))");
  }
  if (q.tag && skip !== "tag") {
    clauses.push(
      "EXISTS (SELECT 1 FROM progress_log p, json_each(p.tags_json) t WHERE p.entry_id = l.id AND t.value = ?)",
    );
    params.push(q.tag);
  }
  if (q.platform && skip !== "platform") {
    clauses.push("EXISTS (SELECT 1 FROM json_each(m.extra_json, '$.platforms') pf WHERE pf.value = ?)");
    params.push(q.platform);
  }
  if (q.owned) {
    const owned = ownedCondition(q.owned);
    clauses.push(owned.sql);
    params.push(...owned.params);
  }
  if (q.playedOn) {
    const played = playedOnCondition(q.playedOn);
    clauses.push(played.sql);
    params.push(...played.params);
  }
  // Trier par nombre de visionnages n'a d'intérêt que pour les œuvres revues : on n'affiche que celles-là.
  if (q.sort === "visionnages") clauses.push(`${COMPLETIONS} >= 2`);
  if (q.rating === "aucune") clauses.push("l.rating IS NULL");
  else if (q.rating) {
    clauses.push("l.rating >= ?");
    params.push(Number(q.rating) * 2);
  }
  const search = normalizeSearch(q.search);
  if (search) {
    // Sans accents ni majuscules, sur le titre français et le titre original (voir search-text.ts).
    clauses.push("m.search_text LIKE ? ESCAPE '\\'");
    params.push(`%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  }
  return { sql: clauses.join(" AND "), params };
}

export interface LibraryPage {
  cards: LibraryCard[];
  total: number;
  page: number;
  pageCount: number;
  /** Nombre d'œuvres par statut, avec tous les autres filtres appliqués. */
  statusCounts: Record<LibraryStatus, number>;
  /** Nombre d'œuvres par type, avec tous les autres filtres appliqués. */
  typeCounts: Record<MediaType, number>;
  /** Genres présents (en français), avec tous les autres filtres appliqués. */
  genres: { label: string; count: number }[];
  /** Années de sortie présentes (« 1971 »), pour les menus décennie puis année. */
  releaseYears: Facet[];
  /** Années de visionnage présentes, de la plus récente à la plus ancienne. */
  watchYears: Facet[];
  /** Tags du journal, du plus utilisé au moins utilisé. */
  tags: Facet[];
  /** Plateformes de sortie (jeux uniquement). */
  platforms: Facet[];
  /** « Possédé sur » : plateformes, launchers, abonnements, émulé (jeux uniquement). */
  owned: OwnedFacet[];
  /** « Joué sur » : plateformes de la liste « Joué sur » de tes jeux. */
  playedOn: Facet[];
}

const zeroCounts = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

type FacetRow = { key: string; n: number };

/** Filtres qui lisent media (genre, année, plateforme, recherche, en diffusion) : sans eux, pas de jointure. */
const needsMedia = (q: LibraryQuery) => Boolean(q.genre || q.decade || q.ongoing || q.platform || normalizeSearch(q.search) || q.sort === "visionnages");
/** Filtres qui lisent le journal (années de visionnage, tags, critiques, tri par visionnages). */
const needsJournal = (q: LibraryQuery) => Boolean(q.watchYear || q.tag || q.withReview || q.sort === "visionnages");

/**
 * Compteurs par statut et par type avec tous les autres filtres appliqués (puces et pagination).
 * Gardés jusqu'au prochain changement de la bibliothèque (ou du journal si un filtre en dépend) ; sans filtre
 * sur media, ils ne lisent que l'index idx_library_user_type_status.
 */
/** Case des compteurs : jeu d'un autre statut, « aussi dans mes envies ». */
const ALSO_WISHLIST = "aussi_envies";

async function getFilteredCounts(db: D1Database, userId: UserId, q: LibraryQuery, v: DataVersions): Promise<{ statusRows: FacetRow[]; typeRows: FacetRow[] }> {
  // Une seule requête « type × statut » avec les autres filtres : les compteurs de statut (filtre de type appliqué)
  // et de type (filtre de statut appliqué) s'en déduisent exactement. Changer de statut ou de type réutilise le cache.
  const others: LibraryQuery = { ...q, type: null, status: null, page: 1 };
  const filters = { ...others, sort: q.sort === "visionnages" ? q.sort : "activite", direction: "desc" };
  const matrix = await cachedVersioned(db, userId, `lib:matrice:${JSON.stringify(filters)}`, [v.library, needsJournal(q) ? v.journal : 0], async () => {
    const where = buildWhere(others, userId);
    // Sans filtre sur media : l'index (user_id, media_type, list_status) suffit, aucune ligne de table lue
    // pour les filtres simples.
    const from = needsMedia(q) ? "library_entries l JOIN media m ON m.id = l.media_id" : "library_entries l INDEXED BY idx_library_user_type_status";
    const [cells, extra] = await db.batch<{ type: MediaType; status: LibraryStatus; n: number }>([
      db
        .prepare(`SELECT l.media_type AS type, l.list_status AS status, COUNT(*) AS n FROM ${from} WHERE ${where.sql} GROUP BY l.media_type, l.list_status`)
        .bind(...where.params),
      // Jeux d'un autre statut cochés « aussi dans mes envies » : comptés en plus dans « Envies ».
      db
        .prepare(
          `SELECT l.media_type AS type, '${ALSO_WISHLIST}' AS status, COUNT(*) AS n FROM ${needsMedia(q) ? from : "library_entries l"}
           WHERE ${where.sql} AND l.wishlisted = 1 AND l.list_status <> 'wishlist' GROUP BY l.media_type`,
        )
        .bind(...where.params),
    ]);
    return [...cells.results, ...extra.results];
  });
  const byStatus = new Map<string, number>();
  const byType = new Map<string, number>();
  for (const cell of matrix) {
    const also = (cell.status as string) === ALSO_WISHLIST;
    const status = also ? "wishlist" : cell.status;
    if (!q.type || cell.type === q.type || (q.withAnime && cell.type === "anime")) byStatus.set(status, (byStatus.get(status) ?? 0) + cell.n);
    // Sans filtre de statut, ces jeux sont déjà comptés sous leur vrai statut.
    if ((!q.status && !also) || status === q.status) byType.set(cell.type, (byType.get(cell.type) ?? 0) + cell.n);
  }
  const rows = (m: Map<string, number>) => [...m.entries()].map(([key, n]) => ({ key, n }));
  return { statusRows: rows(byStatus), typeRows: rows(byType) };
}

/**
 * Menus genre, année de sortie, plateforme, années de visionnage et tags : comptés sur tout le type, sans les
 * autres filtres, et gardés jusqu'à l'ajout ou au retrait d'une œuvre (tags : jusqu'au prochain changement de tag ;
 * années de visionnage : une fois par jour au plus).
 */
async function getTypeFacets(
  db: D1Database,
  userId: UserId,
  type: MediaType | null,
  v: DataVersions,
  withAnime = false,
): Promise<{ genreRows: FacetRow[]; yearRows: FacetRow[]; watchRows: FacetRow[]; tagRows: FacetRow[]; platformRows: FacetRow[] }> {
  // Calculés une fois pour tous les types (lignes par type), puis additionnés pour le type demandé :
  // changer de page de type ne relit rien. Chaque œuvre n'a qu'un type, donc les sommes sont exactes.
  type TypedRow = { type: MediaType; key: string; n: number };
  const base = "l.user_id = ?";
  const catalog = cachedVersioned(db, userId, "lib:catalogue", [v.catalog], async () => {
    const [genreRows, yearRows, platformRows] = await db.batch<TypedRow>([
      db
        .prepare(
          `SELECT l.media_type AS type, g.value AS key, COUNT(*) AS n
           FROM library_entries l JOIN media m ON m.id = l.media_id, json_each(m.extra_json, '$.genres') g
           WHERE ${base} GROUP BY l.media_type, g.value`,
        )
        .bind(userId),
      db
        .prepare(
          `SELECT l.media_type AS type, substr(m.release_date, 1, 4) AS key, COUNT(*) AS n FROM library_entries l JOIN media m ON m.id = l.media_id
           WHERE ${base} AND m.release_date IS NOT NULL GROUP BY l.media_type, key`,
        )
        .bind(userId),
      db
        .prepare(
          `SELECT l.media_type AS type, pf.value AS key, COUNT(*) AS n
           FROM library_entries l JOIN media m ON m.id = l.media_id, json_each(m.extra_json, '$.platforms') pf
           WHERE ${base} AND l.media_type = 'game' GROUP BY pf.value`,
        )
        .bind(userId),
    ]);
    return { genreRows: genreRows.results, yearRows: yearRows.results, platformRows: platformRows.results };
  });
  const watch = cachedVersioned(
    db,
    userId,
    "lib:visionnages",
    [v.catalog, new Date().toISOString().slice(0, 10)],
    async () =>
      (
        await db
          .prepare(
            // Couples (œuvre, année) sans doublon : le journal daté, plus les dates de fin saisies.
            `SELECT l.media_type AS type, w.y AS key, COUNT(*) AS n FROM (
               SELECT p.entry_id, substr(p.logged_at, 1, 4) AS y FROM progress_log p WHERE ${DATED_LOG}
               UNION
               SELECT l.id, substr(l.completed_at, 1, 4) FROM library_entries l WHERE ${base} AND l.completed_at IS NOT NULL
             ) w JOIN library_entries l ON l.id = w.entry_id
             WHERE ${base} GROUP BY l.media_type, w.y`,
          )
          .bind(userId, userId)
          .all<TypedRow>()
      ).results,
    86400_000,
  );
  const tags = cachedVersioned(db, userId, "lib:tags", [v.catalog, v.tags], async () =>
    (
      await db
        .prepare(
          // Index partiel idx_progress_tags : seules les lignes du journal qui ont un tag sont lues.
          `SELECT l.media_type AS type, t.value AS key, COUNT(DISTINCT p.entry_id) AS n
           FROM progress_log p INDEXED BY idx_progress_tags JOIN library_entries l ON l.id = p.entry_id, json_each(p.tags_json) t
           WHERE p.tags_json IS NOT NULL AND +l.user_id = ? GROUP BY l.media_type, t.value`,
        )
        .bind(userId)
        .all<TypedRow>()
    ).results,
  );
  const [c, watchRows, tagRows] = await Promise.all([catalog, watch, tags]);
  /** Lignes du type demandé (ou sommes sur tous les types). */
  const pick = (rows: TypedRow[]): FacetRow[] => {
    const sums = new Map<string, number>();
    for (const r of rows) if (!type || r.type === type || (withAnime && r.type === "anime")) sums.set(r.key, (sums.get(r.key) ?? 0) + r.n);
    return [...sums.entries()].map(([key, n]) => ({ key, n }));
  };
  return {
    genreRows: pick(c.genreRows),
    yearRows: pick(c.yearRows),
    platformRows: type === "game" ? pick(c.platformRows).sort((a, b) => b.n - a.n) : [],
    watchRows: pick(watchRows),
    tagRows: pick(tagRows)
      .sort((a, b) => b.n - a.n)
      .slice(0, 100),
  };
}

/**
 * Une page de la grille : un lot de compteurs (statut, type, genre, années, tags, plateformes), puis les affiches.
 * `pageSize` dépend de l'affichage (petites affiches = plus d'œuvres par page).
 */
/** Plateformes des jeux de ta bibliothèque, les plus fréquentes d'abord : celles du filtre « Plateforme ». */
export async function getGamePlatforms(db: D1Database, userId: UserId): Promise<string[]> {
  const facets = await getTypeFacets(db, userId, "game", await getVersions(db, userId));
  return facets.platformRows.map((r) => r.key);
}

export async function getLibraryPage(db: D1Database, userId: UserId, q: LibraryQuery, pageSize = PAGE_SIZE): Promise<LibraryPage> {
  const versions = await getVersions(db, userId);
  // Page entière gardée jusqu'au prochain changement (une heure au plus, pour les sorties sur les vignettes).
  return cachedVersioned(
    db,
    userId,
    `lib:page:${pageSize}:${JSON.stringify(q)}`,
    [versions.catalog, versions.library, versions.journal, versions.tags],
    () => computeLibraryPage(db, userId, q, pageSize, versions),
    3600_000,
  );
}

async function computeLibraryPage(db: D1Database, userId: UserId, q: LibraryQuery, pageSize: number, versions: DataVersions): Promise<LibraryPage> {
  const [counts, facets, owned, playedOn] = await Promise.all([
    getFilteredCounts(db, userId, q, versions),
    getTypeFacets(db, userId, q.type, versions, q.withAnime === true),
    q.type === "game" ? getOwnedFacets(db, userId, versions) : Promise.resolve([]),
    q.type === "game" ? getPlayedOnFacets(db, userId, versions) : Promise.resolve([]),
  ]);
  const { statusRows, typeRows } = counts;
  const { genreRows, yearRows, watchRows, tagRows, platformRows } = facets;
  const statusCounts = zeroCounts(LIBRARY_STATUSES);
  for (const row of statusRows) statusCounts[row.key as LibraryStatus] = row.n;
  const typeCounts = zeroCounts(MEDIA_TYPES);
  for (const row of typeRows) typeCounts[row.key as MediaType] = row.n;

  const total = q.status
    ? statusCounts[q.status]
    : Object.values(statusCounts).reduce((sum, n) => sum + n, 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, q.page), pageCount);

  const where = buildWhere(q, userId);
  const direction = q.direction === "asc" ? "ASC" : "DESC";
  const { results } = await db
    .prepare(
      `SELECT ${CARD_COLUMNS}, ${SORT_SQL[q.sort]} AS sort_value
       FROM library_entries l JOIN media m ON m.id = l.media_id
       WHERE ${where.sql}
       ORDER BY ${SORT_SQL[q.sort]} ${direction} NULLS LAST, l.id DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...where.params, pageSize, (page - 1) * pageSize)
    .all<CardRow>();

  const genres = groupGenres(genreRows.map((r) => ({ genre: r.key, n: r.n })));
  const toFacets = (rows: { key: string; n: number }[] | undefined) =>
    (rows ?? []).filter((r) => r.key).map((r) => ({ value: String(r.key), count: r.n }));
  return {
    cards: results.map(toCard),
    total,
    page,
    pageCount,
    statusCounts,
    typeCounts,
    genres,
    releaseYears: toFacets(yearRows).sort((a, b) => b.value.localeCompare(a.value)),
    watchYears: toFacets(watchRows).sort((a, b) => b.value.localeCompare(a.value)),
    tags: toFacets(tagRows),
    platforms: toFacets(platformRows),
    owned,
    playedOn,
  };
}

// ---------------------------------------------------------------------
// Page d'un type (/films, /series…)
// ---------------------------------------------------------------------

export interface TypeOverview {
  statusCounts: Record<LibraryStatus, number>;
  favoriteCount: number;
  rows: Record<LibraryStatus, LibraryCard[]>;
  favorites: LibraryCard[];
}

/** Ordre de chaque rangée : terminés par date de fin, watchlist par date d'ajout, le reste par activité. */
const ROW_ORDER = `CASE l.list_status
  WHEN 'completed' THEN COALESCE(l.completed_at, l.created_at)
  WHEN 'planned' THEN l.created_at
  WHEN 'wishlist' THEN l.created_at
  ELSE ${LAST_ACTIVITY} END`;

/**
 * Page d'un type (sauf l'activité, dans activity.ts), en une seule série de 3 requêtes, gardée jusqu'au prochain changement de la bibliothèque ou du journal, et une heure au plus
 * (sorties affichées sur les vignettes).
 */
/** `withAnime` : page Séries avec tes animés en plus (interrupteur « Afficher aussi mes animés »). */
export async function getTypeOverview(db: D1Database, userId: UserId, type: MediaType, withAnime = false): Promise<TypeOverview> {
  const v = await getVersions(db, userId);
  const types = withAnime && type !== "anime" ? [type, "anime"] : [type];
  return cachedVersioned(db, userId, `type:${types.join("+")}`, [v.library, v.journal], () => computeTypeOverview(db, userId, types), 3600_000);
}

async function computeTypeOverview(db: D1Database, userId: UserId, types: string[]): Promise<TypeOverview> {
  const inTypes = `l.media_type IN (${types.map(() => "?").join(", ")})`;
  const [counts, rows, favorites, alsoWishlist] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT l.list_status AS key, COUNT(*) AS n, SUM(l.is_favorite) AS fav FROM library_entries l
         WHERE l.user_id = ? AND ${inTypes} GROUP BY l.list_status`,
      )
      .bind(userId, ...types),
    db
      .prepare(
        `SELECT * FROM (
           SELECT ${CARD_COLUMNS},
                  ROW_NUMBER() OVER (PARTITION BY l.list_status ORDER BY ${ROW_ORDER} DESC, l.id DESC) AS rn
           FROM library_entries l JOIN media m ON m.id = l.media_id
           WHERE l.user_id = ? AND ${inTypes}
         ) WHERE rn <= ?`,
      )
      .bind(userId, ...types, ROW_SIZE),
    db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM library_entries l JOIN media m ON m.id = l.media_id
         WHERE l.user_id = ? AND ${inTypes} AND l.is_favorite = 1
         ORDER BY l.rating DESC NULLS LAST, ${LAST_ACTIVITY} DESC LIMIT ?`,
      )
      .bind(userId, ...types, ROW_SIZE),
    // Jeux d'un autre statut, « aussi dans mes envies » : en plus dans la rangée et le compteur « Envies ».
    db
      .prepare(
        `SELECT ${CARD_COLUMNS}, COUNT(*) OVER () AS total FROM library_entries l JOIN media m ON m.id = l.media_id
         WHERE l.user_id = ? AND ${inTypes} AND l.wishlisted = 1 AND l.list_status <> 'wishlist'
         ORDER BY l.updated_at DESC, l.id DESC LIMIT ?`,
      )
      .bind(userId, ...types, ROW_SIZE),
  ]);

  const statusCounts = zeroCounts(LIBRARY_STATUSES);
  let favoriteCount = 0;
  for (const row of counts.results as { key: LibraryStatus; n: number; fav: number | null }[]) {
    statusCounts[row.key] = row.n;
    favoriteCount += row.fav ?? 0;
  }

  const byStatus = Object.fromEntries(LIBRARY_STATUSES.map((s) => [s, [] as LibraryCard[]])) as Record<
    LibraryStatus,
    LibraryCard[]
  >;
  for (const row of rows.results as unknown as CardRow[]) byStatus[row.status].push(toCard(row));
  const also = alsoWishlist.results as unknown as (CardRow & { total: number })[];
  if (also.length > 0) {
    statusCounts.wishlist += also[0].total;
    byStatus.wishlist = [...byStatus.wishlist, ...also.map(toCard)].slice(0, ROW_SIZE);
  }

  return {
    statusCounts,
    favoriteCount,
    rows: byStatus,
    favorites: (favorites.results as unknown as CardRow[]).map(toCard),
  };
}

// ---------------------------------------------------------------------
// Bandeau « En ce moment »
// ---------------------------------------------------------------------

export interface FocusOverview {
  /** Focus de chaque type (au plus un par type). */
  cards: Partial<Record<MediaType, LibraryCard>>;
  /** Taille de la watchlist / du backlog de chaque type (pour proposer le tirage au sort). */
  plannedCounts: Record<MediaType, number>;
}

/** Focus actuels (d'un type, ou de tous) et taille des watchlists / backlogs : 2 requêtes. */
/** Focus et compteurs du backlog, gardés jusqu'au prochain changement (une heure au plus, pour les sorties). */
export async function getFocusOverview(db: D1Database, userId: UserId, type: MediaType | null = null): Promise<FocusOverview> {
  const v = await getVersions(db, userId);
  return cachedVersioned(db, userId, `focus:${type ?? "tout"}`, [v.library, v.journal], () => computeFocusOverview(db, userId, type), 3600_000);
}

async function computeFocusOverview(db: D1Database, userId: UserId, type: MediaType | null): Promise<FocusOverview> {
  const typeFilter = type ? "AND l.media_type = ?" : "";
  const typeParams = type ? [type] : [];
  const versions = await getVersions(db, userId);
  const [focusRows, planned] = await Promise.all([
    db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM focus fo
         JOIN library_entries l ON l.id = fo.entry_id JOIN media m ON m.id = l.media_id
         WHERE fo.user_id = ? ${typeFilter}`,
      )
      .bind(userId, ...typeParams)
      .all(),
    // Taille du backlog par type : ne dépend que des statuts, gardée jusqu'au prochain changement de la bibliothèque
    // (une session notée ne la fait pas recalculer).
    cachedVersioned(db, userId, "backlog:compteurs", [versions.library], async () =>
      (
        await db
          .prepare(
            // Index idx_library_user_type_status : seules les entrées du backlog sont lues, dans l'index.
            `SELECT l.media_type AS key, COUNT(*) AS n FROM library_entries l INDEXED BY idx_library_user_type_status
             WHERE l.user_id = ? AND l.media_type IN (${MEDIA_TYPES.map(() => "?").join(", ")}) AND l.list_status = 'planned'
             GROUP BY l.media_type`,
          )
          .bind(userId, ...MEDIA_TYPES)
          .all<{ key: MediaType; n: number }>()
      ).results,
    ),
  ]);
  const cards: Partial<Record<MediaType, LibraryCard>> = {};
  for (const row of focusRows.results as unknown as CardRow[]) cards[row.type] = toCard(row);
  const plannedCounts = zeroCounts(MEDIA_TYPES);
  for (const row of planned) if (!type || row.key === type) plannedCounts[row.key] = row.n;
  return { cards, plannedCounts };
}

/** Colonnes d'une vignette et conversion d'une ligne, pour d'autres pages (Aujourd'hui). */
export const CARD_COLUMNS_SQL = CARD_COLUMNS;
export const cardFromRow = (row: Record<string, unknown>): LibraryCard => toCard(row as unknown as CardRow);
