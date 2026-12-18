// Activité (v0.15, PR 2b) : ce que toi et tes amis voyez, lisez, jouez, notez, critiquez et ajoutez à vos listes.
// Chaque compte a sa propre activité gardée en cache (jusqu'au prochain changement de sa bibliothèque ou de son journal) ;
// le fil mélange ces activités, applique les réglages de partage de chaque ami, puis regroupe ce qui va ensemble
// (épisodes et chapitres d'une même œuvre le même jour, ajouts du même jour).
import { CARD_COLUMNS_SQL, cardFromRow } from "./browse";
import type { LibraryCard } from "./browse-shared";
import { dayOf } from "./calendar-shared";
import { cachedVersioned, getVersions } from "./data-version";
import { friendIds } from "./friends";
import { parsePrivacy, type Privacy } from "./friends-shared";
import type { LibraryStatus, MediaType } from "./types";
import { hideSpoilers } from "./spoiler";
import { asUserId, type UserId } from "./user";

/** Lignes gardées par compte (et par type) : de quoi remplir plusieurs pages du fil. */
const PER_USER = 150;

/** Une ligne d'activité d'un compte, avant les réglages de partage et les regroupements. */
interface RawActivity {
  id: string;
  /** log = journal ; done = terminée sans journal (dates MyAnimeList…) ; season = critique de saison ; add = ajout. */
  kind: "log" | "done" | "season" | "add";
  at: string;
  logKind: string | null;
  season: number | null;
  episode: number | null;
  chapter: number | null;
  volume: number | null;
  rating: number | null;
  review: string | null;
  /** Critique marquée « spoiler » par son auteur. */
  spoiler: boolean;
  note: string | null;
  minutes: number | null;
  undated: boolean;
  /** Arrivée par un import (journal importé, œuvre créée par un import). */
  imported: boolean;
  card: LibraryCard;
}

/** Un numéro vu / lu : épisode (avec sa saison), chapitre ou tome. */
export interface ActivityNumber {
  season: number | null;
  episode: number | null;
  chapter: number | null;
  volume: number | null;
}

export interface ActivityAuthor {
  id: UserId;
  username: string;
}

/** Une ligne du fil. `who` : null pour toi. */
export type FeedItem =
  | {
      kind: "log" | "done" | "season";
      id: string;
      who: ActivityAuthor | null;
      at: string;
      day: string;
      card: LibraryCard;
      logKind: string | null;
      /** Numéros regroupés (du plus petit au plus grand) ; un seul pour une ligne simple. */
      numbers: ActivityNumber[];
      season: number | null;
      rating: number | null;
      review: string | null;
      /** Critique cachée derrière l'alerte « spoiler » pour toi (ton ami en est plus loin que toi). */
      spoiler: boolean;
      note: string | null;
      minutes: number | null;
      undated: boolean;
    }
  | {
      kind: "add";
      id: string;
      who: ActivityAuthor | null;
      at: string;
      day: string;
      /** Œuvres ajoutées ce jour-là, les plus récentes d'abord. */
      cards: LibraryCard[];
    };

/** À qui appartient l'activité affichée : toi et tes amis, toi seul, ou tes amis seuls. */
export type FeedScope = "all" | "me" | "friends";

/** Activité d'un compte (`friend` : vue par un ami, sans les œuvres masquées), gardée en cache. */
async function rawActivity(db: D1Database, userId: UserId, type: MediaType | null, friend: boolean, alsoType: MediaType | null = null): Promise<RawActivity[]> {
  const v = await getVersions(db, userId);
  const key = `activite:${type ?? "tout"}${alsoType ? `+${alsoType}` : ""}${friend ? ":amis" : ""}`;
  return cachedVersioned(
    db,
    userId,
    key,
    [v.library, v.journal, v.catalog],
    async () => {
      const own = `l0.user_id = ?1 AND (?2 IS NULL OR l0.media_type IN (?2, ?4))${friend ? " AND l0.hidden_from_friends = 0" : ""}`;
      // Colonnes préfixées « a_ » : celles de la carte (note de l'œuvre, saison en cours…) porteraient le même nom.
      const { results } = await db
        .prepare(
          `SELECT x.*, ${CARD_COLUMNS_SQL} FROM (
             SELECT 'l' || p.id AS a_id, 'log' AS a_kind, p.logged_at AS a_at, p.kind AS a_log_kind, p.season AS a_season,
                    p.episode AS a_episode, p.chapter AS a_chapter, p.volume AS a_volume, p.rating AS a_rating, p.review AS a_review,
                    p.review_spoiler AS a_spoiler, p.note AS a_note, p.duration_minutes AS a_minutes, p.undated AS a_undated,
                    (p.external_ref IS NOT NULL) AS a_imported, p.entry_id AS a_entry
             FROM progress_log p JOIN library_entries l0 ON l0.id = p.entry_id
             WHERE ${own} AND p.kind <> 'pause'
             UNION ALL
             SELECT 'd' || l0.id, 'done', l0.completed_at, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, 0, l0.imported, l0.id
             FROM library_entries l0
             WHERE ${own} AND l0.completed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM progress_log p WHERE p.entry_id = l0.id)
             UNION ALL
             SELECT 's' || r.id, 'season', r.logged_at, NULL, r.season, NULL, NULL, NULL, r.rating, r.review, r.review_spoiler, NULL, NULL, r.undated, 0, r.entry_id
             FROM season_reviews r JOIN library_entries l0 ON l0.id = r.entry_id
             WHERE ${own}
             UNION ALL
             SELECT 'a' || l0.id, 'add', l0.created_at, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, 0, l0.imported, l0.id
             FROM library_entries l0
             WHERE ${own}
             ORDER BY a_at DESC LIMIT ?3
           ) x JOIN library_entries l ON l.id = x.a_entry JOIN media m ON m.id = l.media_id
           ORDER BY x.a_at DESC, x.a_id DESC`,
        )
        .bind(userId, type, PER_USER, alsoType ?? type)
        .all<Record<string, unknown>>();
      return results.map((row) => ({
        id: String(row.a_id),
        kind: row.a_kind as RawActivity["kind"],
        at: String(row.a_at),
        logKind: (row.a_log_kind as string | null) ?? null,
        season: (row.a_season as number | null) ?? null,
        episode: (row.a_episode as number | null) ?? null,
        chapter: (row.a_chapter as number | null) ?? null,
        volume: (row.a_volume as number | null) ?? null,
        rating: (row.a_rating as number | null) ?? null,
        review: (row.a_review as string | null) || null,
        spoiler: row.a_spoiler === 1,
        note: (row.a_note as string | null) ?? null,
        minutes: (row.a_minutes as number | null) ?? null,
        undated: row.a_undated === 1,
        imported: row.a_imported === 1,
        card: cardFromRow(row),
      }));
    },
    3600_000,
  );
}

/** Statut d'une œuvre → réglage de partage qui la montre. */
const shareKey = (status: LibraryStatus): keyof Privacy => (status === "planned" ? "lists" : status === "wishlist" ? "wishlist" : "library");

/**
 * Ce qu'un ami montre de son activité : rien d'importé ni de sans date, ses notes et critiques seulement s'il les
 * partage, ses ajouts seulement pour les listes qu'il partage.
 */
function forFriend(items: RawActivity[], privacy: Privacy): RawActivity[] {
  const out: RawActivity[] = [];
  for (const item of items) {
    if (item.imported || item.undated || item.kind === "done") continue;
    if (item.kind === "add") {
      if (privacy[shareKey(item.card.status)]) out.push(item);
      continue;
    }
    const rating = privacy.ratings ? item.rating : null;
    const review = privacy.reviews ? item.review : null;
    // Une critique de saison n'est que sa note et son texte.
    if (item.kind === "season" && rating === null && review === null) continue;
    out.push({ ...item, rating, review, card: privacy.ratings ? item.card : { ...item.card, rating: null } });
  }
  return out;
}

/** Tes propres ajouts : sans ceux des imports (le reste de ton activité est montré comme avant). */
const forMe = (items: RawActivity[]) => items.filter((item) => !(item.kind === "add" && item.imported));

/** Tes amis qui partagent leur activité, avec leurs réglages. */
async function sharingFriends(db: D1Database, me: UserId): Promise<{ author: ActivityAuthor; privacy: Privacy }[]> {
  const ids = await friendIds(db, me);
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare("SELECT id, username, privacy_json FROM users WHERE id IN (SELECT value FROM json_each(?)) AND username IS NOT NULL")
    .bind(JSON.stringify(ids))
    .all<{ id: number; username: string; privacy_json: string | null }>();
  return results
    .map((r) => ({ author: { id: asUserId(r.id), username: r.username }, privacy: parsePrivacy(r.privacy_json) }))
    .filter((f) => f.privacy.activity);
}

/** Lignes regroupables : un épisode, un chapitre ou un tome, sans note ni critique. */
const groupable = (item: RawActivity) =>
  item.kind === "log" && (item.logKind === "episode" || item.logKind === "chapter" || item.logKind === "volume") && item.rating === null && item.review === null;

const numberOf = (item: RawActivity): ActivityNumber => ({ season: item.season, episode: item.episode, chapter: item.chapter, volume: item.volume });

const compareNumbers = (a: ActivityNumber, b: ActivityNumber) =>
  (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0) || (a.chapter ?? 0) - (b.chapter ?? 0) || (a.volume ?? 0) - (b.volume ?? 0);

/** Range les lignes (les plus récentes d'abord) en lignes du fil, en regroupant ce qui va ensemble. */
export function groupActivity(lines: { who: ActivityAuthor | null; item: RawActivity }[], timeZone: string): FeedItem[] {
  const feed: FeedItem[] = [];
  const groups = new Map<string, FeedItem>();
  for (const { who, item } of lines) {
    const day = dayOf(item.at, timeZone);
    const owner = who ? String(who.id) : "moi";
    if (item.kind === "add") {
      const key = `${owner}|${day}|add`;
      const group = groups.get(key);
      if (group?.kind === "add") {
        group.cards.push(item.card);
        continue;
      }
      const created: FeedItem = { kind: "add", id: `${owner}-${item.id}`, who, at: item.at, day, cards: [item.card] };
      groups.set(key, created);
      feed.push(created);
      continue;
    }
    const key = groupable(item) ? `${owner}|${day}|${item.card.entryId}|${item.logKind}` : null;
    const group = key ? groups.get(key) : undefined;
    if (group && group.kind !== "add") {
      group.numbers.push(numberOf(item));
      group.numbers.sort(compareNumbers);
      continue;
    }
    const created: FeedItem = {
      kind: item.kind,
      id: `${owner}-${item.id}`,
      who,
      at: item.at,
      day,
      card: item.card,
      logKind: item.logKind,
      numbers: [numberOf(item)],
      season: item.season,
      rating: item.rating,
      review: item.review,
      spoiler: item.spoiler === true && item.review !== null,
      note: item.note,
      minutes: item.minutes,
      undated: item.undated,
    };
    if (key) groups.set(key, created);
    feed.push(created);
  }
  return feed;
}

/**
 * Fil d'activité : le tien, celui de tes amis, ou les deux mélangés (les plus récents d'abord), d'un type ou de tous.
 * `offset` / `limit` : pagination sur les lignes regroupées.
 */
export async function getFeed(
  db: D1Database,
  me: UserId,
  options: { scope: FeedScope; type: MediaType | null; alsoType?: MediaType | null; timeZone: string; limit: number; offset?: number },
): Promise<{ items: FeedItem[]; more: boolean; friendCount: number }> {
  const friends = options.scope === "me" ? [] : await sharingFriends(db, me);
  const sources = await Promise.all([
    options.scope === "friends" ? Promise.resolve([]) : rawActivity(db, me, options.type, false, options.alsoType ?? null).then((items) => forMe(items).map((item) => ({ who: null, item }))),
    ...friends.map((f) =>
      rawActivity(db, f.author.id, options.type, true, options.alsoType ?? null).then((items) => forFriend(items, f.privacy).map((item) => ({ who: f.author, item }))),
    ),
  ]);
  const lines = sources.flat().sort((a, b) => (a.item.at < b.item.at ? 1 : a.item.at > b.item.at ? -1 : 0));
  const feed = groupActivity(lines, options.timeZone);
  const offset = options.offset ?? 0;
  const items = feed.slice(offset, offset + options.limit);
  // Critiques « spoiler » de tes amis : cachées derrière l'alerte si tu n'en es pas encore là (les tiennes, jamais).
  const hidden = await hideSpoilers(db, me, items, (item) =>
    item.kind === "add" || item.who === null
      ? null
      : {
          spoiler: item.spoiler,
          review: item.review,
          mediaId: item.card.mediaId,
          type: item.card.type,
          point: { kind: item.kind === "season" ? "season" : "log", logKind: item.logKind, ...item.numbers[0], season: item.season ?? item.numbers[0].season },
        },
  );
  for (const item of items) if (item.kind !== "add") item.spoiler = hidden.get(item) === true;
  return { items, more: feed.length > offset + options.limit, friendCount: friends.length };
}
