// Amis (migration 0028) : demandes d'amis, réglages de partage, profils (bibliothèque, listes, notes et critiques, focus),
// top 3 par type. Tout ce qui est montré à un autre compte respecte ses réglages et ses œuvres masquées : vérifié ici,
// côté serveur, à chaque lecture.
import { cachedVersioned, getVersions } from "./data-version";
import { CARD_COLUMNS_SQL, cardFromRow } from "./browse";
import type { LibraryCard } from "./browse-shared";
import { parsePrivacy, type Privacy, type Relation } from "./friends-shared";
import { usernameKey } from "./signup";
import { MEDIA_TYPES, type MediaType } from "./types";
import { asUserId, type UserId } from "./user";

export interface Member {
  id: UserId;
  username: string;
  createdAt: string;
}

/** Compte d'un pseudo (sans tenir compte des majuscules ni des accents). */
export async function getMember(db: D1Database, username: string): Promise<Member | null> {
  const { results } = await db
    .prepare("SELECT id, username, created_at FROM users WHERE username IS NOT NULL")
    .all<{ id: number; username: string; created_at: string }>();
  const key = usernameKey(username);
  const row = results.find((r) => usernameKey(r.username) === key);
  return row ? { id: asUserId(row.id), username: row.username, createdAt: row.created_at } : null;
}

/** Lien entre toi et un autre compte. */
export async function relationOf(db: D1Database, me: UserId, other: UserId): Promise<{ relation: Relation; since: string | null }> {
  if (me === other) return { relation: "self", since: null };
  const row = await db
    .prepare(
      `SELECT requester_id, status, accepted_at FROM friendships
       WHERE (requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1)`,
    )
    .bind(me, other)
    .first<{ requester_id: number; status: "pending" | "accepted"; accepted_at: string | null }>();
  if (!row) return { relation: "none", since: null };
  if (row.status === "accepted") return { relation: "friend", since: row.accepted_at };
  return { relation: row.requester_id === me ? "sent" : "received", since: null };
}

export interface Person extends Member {
  relation: Relation;
  since: string | null;
}

/** Tous les comptes (avec un pseudo), et ton lien avec chacun : demandes reçues d'abord, puis amis, puis les autres. */
export async function listPeople(db: D1Database, me: UserId): Promise<Person[]> {
  const { results } = await db
    .prepare(
      `SELECT u.id, u.username, u.created_at, f.requester_id, f.status, f.accepted_at
       FROM users u
       LEFT JOIN friendships f ON (f.requester_id = ?1 AND f.addressee_id = u.id) OR (f.requester_id = u.id AND f.addressee_id = ?1)
       WHERE u.id <> ?1 AND u.username IS NOT NULL`,
    )
    .bind(me)
    .all<{ id: number; username: string; created_at: string; requester_id: number | null; status: string | null; accepted_at: string | null }>();
  const order: Record<Relation, number> = { received: 0, friend: 1, sent: 2, none: 3, self: 4 };
  return results
    .map((r) => {
      const relation: Relation = !r.status ? "none" : r.status === "accepted" ? "friend" : r.requester_id === me ? "sent" : "received";
      return { id: asUserId(r.id), username: r.username, createdAt: r.created_at, relation, since: r.accepted_at };
    })
    .sort((a, b) => order[a.relation] - order[b.relation] || a.username.localeCompare(b.username, "fr"));
}

/** Tes amis (identifiants). */
export async function friendIds(db: D1Database, me: UserId): Promise<UserId[]> {
  const { results } = await db
    .prepare(
      `SELECT addressee_id AS id FROM friendships WHERE requester_id = ?1 AND status = 'accepted'
       UNION SELECT requester_id FROM friendships WHERE addressee_id = ?1 AND status = 'accepted'`,
    )
    .bind(me)
    .all<{ id: number }>();
  return results.map((r) => asUserId(r.id));
}

export type FriendAction = "request" | "accept" | "remove";

/**
 * Demander en ami, accepter, ou défaire (refuser une demande, annuler la sienne, retirer un ami).
 * Demander quelqu'un qui t'a déjà demandé : vous devenez amis. Renvoie le compte à prévenir (notification), s'il y en a un.
 */
export async function changeFriendship(db: D1Database, me: UserId, other: UserId, action: FriendAction): Promise<{ notify: UserId | null; relation: Relation }> {
  if (me === other) throw new Error("C'est toi.");
  const current = (await relationOf(db, me, other)).relation;
  const now = new Date().toISOString();
  const me1 = await db.prepare("SELECT username FROM users WHERE id = ?").bind(me).first<{ username: string | null }>();
  const name = me1?.username ?? "Quelqu'un";
  const push = (to: UserId, title: string, body: string, url: string) =>
    db.prepare("INSERT INTO push_messages (user_id, title, body, url, tag) VALUES (?, ?, ?, ?, 'amis')").bind(to, title, body, url);
  if (action === "remove") {
    await db
      .prepare("DELETE FROM friendships WHERE (requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1)")
      .bind(me, other)
      .run();
    return { notify: null, relation: "none" };
  }
  if (current === "friend" || current === "sent") return { notify: null, relation: current };
  if (current === "received") {
    // Accepter (ou demander quelqu'un qui t'a déjà demandé).
    await db.batch([
      db
        .prepare("UPDATE friendships SET status = 'accepted', accepted_at = ? WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'")
        .bind(now, other, me),
      push(other, `${name} a accepté ta demande d'ami`, "Vous êtes amis sur Omnilog.", `/amis/${encodeURIComponent(name)}`),
    ]);
    return { notify: other, relation: "friend" };
  }
  if (action === "accept") return { notify: null, relation: current };
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO friendships (requester_id, addressee_id) VALUES (?, ?)").bind(me, other),
    push(other, `${name} veut être ton ami`, "Accepte ou refuse sa demande sur la page Amis.", "/amis"),
  ]);
  return { notify: other, relation: "sent" };
}

/** Demandes d'amis reçues en attente (pastille du menu Amis). */
export async function pendingRequestCount(db: D1Database, me: UserId): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM friendships WHERE addressee_id = ? AND status = 'pending'").bind(me).first<{ n: number }>();
  return row?.n ?? 0;
}

// ---------- Réglages de partage ----------

export async function getPrivacy(db: D1Database, userId: UserId): Promise<Privacy> {
  const row = await db.prepare("SELECT privacy_json FROM users WHERE id = ?").bind(userId).first<{ privacy_json: string | null }>();
  return parsePrivacy(row?.privacy_json);
}

export async function setPrivacy(db: D1Database, userId: UserId, patch: Partial<Privacy>): Promise<Privacy> {
  const next = { ...(await getPrivacy(db, userId)), ...patch };
  await db.prepare("UPDATE users SET privacy_json = ? WHERE id = ?").bind(JSON.stringify(next), userId).run();
  return next;
}

/** Masquer / montrer une de tes œuvres à tes amis. false si l'entrée n'est pas à toi. */
export async function setHidden(db: D1Database, userId: UserId, entryId: number, hidden: boolean): Promise<boolean> {
  const result = await db
    .prepare("UPDATE library_entries SET hidden_from_friends = ? WHERE id = ? AND user_id = ?")
    .bind(hidden ? 1 : 0, entryId, userId)
    .run();
  return result.meta.changes > 0;
}

// ---------- Top 3 ----------

export interface TopItem {
  rank: number;
  card: LibraryCard;
}
export type Tops = Partial<Record<MediaType, TopItem[]>>;

/**
 * Tops d'un compte, par type. `view` : "self" (tout), "friend" (top 3, sans les œuvres masquées), "other" (top 1 seulement,
 * sans les œuvres masquées). La note n'est donnée qu'à toi, ou à un ami si le compte montre ses notes.
 */
export async function getTops(db: D1Database, userId: UserId, view: "self" | "friend" | "other", showRatings = true): Promise<Tops> {
  const { results } = await db
    .prepare(
      `SELECT t.rank, ${CARD_COLUMNS_SQL} FROM user_tops t
       JOIN library_entries l ON l.id = t.entry_id JOIN media m ON m.id = l.media_id
       WHERE t.user_id = ? ${view === "self" ? "" : "AND l.hidden_from_friends = 0"} ${view === "other" ? "AND t.rank = 1" : ""}
       ORDER BY t.media_type, t.rank`,
    )
    .bind(userId)
    .all<Record<string, unknown> & { rank: number }>();
  const tops: Tops = {};
  for (const row of results) {
    const card = cardFromRow(row);
    if (view !== "self" && !showRatings) card.rating = null;
    (tops[card.type] ??= []).push({ rank: row.rank, card });
  }
  // « other » : le premier du classement visible (un top 1 masqué n'est pas remplacé par le 2).
  return tops;
}

/** Remplace ton top 3 d'un type (trois entrées de ta bibliothèque de ce type, ou moins ; pas deux fois la même). */
export async function setTop(db: D1Database, userId: UserId, type: MediaType, entryIds: number[]): Promise<boolean> {
  const ids = entryIds.slice(0, 3);
  if (new Set(ids).size !== ids.length) return false;
  if (ids.length > 0) {
    const { results } = await db
      .prepare("SELECT id FROM library_entries WHERE id IN (SELECT value FROM json_each(?)) AND user_id = ? AND media_type = ?")
      .bind(JSON.stringify(ids), userId, type)
      .all<{ id: number }>();
    if (results.length !== ids.length) return false;
  }
  const insert = db.prepare("INSERT INTO user_tops (user_id, media_type, rank, entry_id) VALUES (?, ?, ?, ?)");
  await db.batch([
    db.prepare("DELETE FROM user_tops WHERE user_id = ? AND media_type = ?").bind(userId, type),
    // Une œuvre déjà dans le top d'un autre rang (même type, déjà supprimé ci-dessus) ne peut pas y être ailleurs.
    ...ids.map((id, i) => insert.bind(userId, type, i + 1, id)),
  ]);
  return true;
}

/** Choix du top : tes œuvres de ce type dont le titre contient `query` (12 au plus). */
export async function searchOwnEntries(db: D1Database, userId: UserId, type: MediaType, query: string): Promise<LibraryCard[]> {
  const q = query.trim().toLowerCase();
  const { results } = await db
    .prepare(
      `SELECT ${CARD_COLUMNS_SQL} FROM library_entries l JOIN media m ON m.id = l.media_id
       WHERE l.user_id = ? AND l.media_type = ? ${q ? "AND (instr(lower(m.title), ?) > 0 OR instr(lower(COALESCE(m.original_title, '')), ?) > 0)" : ""}
       ORDER BY l.rating IS NULL, l.rating DESC, m.title LIMIT 12`,
    )
    .bind(...(q ? [userId, type, q, q] : [userId, type]))
    .all<Record<string, unknown>>();
  return results.map(cardFromRow);
}

// ---------- Profil d'un ami ----------

export const PROFILE_PAGE_SIZE = 48;

/**
 * Bibliothèque d'un ami (sans ses œuvres masquées) : un type, et les statuts qu'il montre.
 * `statuses` vide : rien. Gardée en cache jusqu'au prochain changement de sa bibliothèque.
 */
export async function friendLibrary(
  db: D1Database,
  friendId: UserId,
  options: { type: MediaType; statuses: string[]; page: number; showRatings: boolean },
): Promise<{ cards: LibraryCard[]; total: number; counts: Partial<Record<MediaType, number>> }> {
  if (options.statuses.length === 0) return { cards: [], total: 0, counts: {} };
  const v = await getVersions(db, friendId);
  const statuses = [...options.statuses].sort();
  const data = await cachedVersioned(db, friendId, `ami:biblio:${options.type}:${statuses.join(",")}:${options.page}`, [v.library, v.catalog], async () => {
    const [rows, totals] = await db.batch<Record<string, unknown>>([
      db
        .prepare(
          `SELECT ${CARD_COLUMNS_SQL} FROM library_entries l JOIN media m ON m.id = l.media_id
           WHERE l.user_id = ? AND l.media_type = ? AND l.hidden_from_friends = 0 AND l.list_status IN (SELECT value FROM json_each(?))
           ORDER BY COALESCE(l.completed_at, l.updated_at, l.created_at) DESC, l.id DESC LIMIT ? OFFSET ?`,
        )
        .bind(friendId, options.type, JSON.stringify(statuses), PROFILE_PAGE_SIZE, (options.page - 1) * PROFILE_PAGE_SIZE),
      db
        .prepare(
          `SELECT l.media_type AS type, COUNT(*) AS n FROM library_entries l
           WHERE l.user_id = ? AND l.hidden_from_friends = 0 AND l.list_status IN (SELECT value FROM json_each(?)) GROUP BY l.media_type`,
        )
        .bind(friendId, JSON.stringify(statuses)),
    ]);
    const counts = Object.fromEntries((totals.results as { type: MediaType; n: number }[]).map((r) => [r.type, r.n]));
    return { cards: rows.results.map(cardFromRow), total: counts[options.type] ?? 0, counts };
  });
  if (!options.showRatings) for (const c of data.cards) c.rating = null;
  return data;
}

export interface FriendReview {
  id: string;
  card: LibraryCard;
  kind: "log" | "season";
  season: number | null;
  rating: number | null;
  review: string | null;
  loggedAt: string | null;
}

/** Notes et critiques d'un ami (journal et critiques de saison, sans ses œuvres masquées), les plus récentes d'abord. */
export async function friendReviews(
  db: D1Database,
  friendId: UserId,
  options: { ratings: boolean; reviews: boolean; page: number },
): Promise<{ items: FriendReview[]; more: boolean }> {
  if (!options.ratings && !options.reviews) return { items: [], more: false };
  const want = [options.ratings ? "x.rating IS NOT NULL" : null, options.reviews ? "x.review IS NOT NULL AND x.review <> ''" : null].filter(Boolean).join(" OR ");
  const v = await getVersions(db, friendId);
  const key = `ami:critiques:${options.ratings ? 1 : 0}${options.reviews ? 1 : 0}:${options.page}`;
  const data = await cachedVersioned(db, friendId, key, [v.journal, v.library, v.catalog], async () => {
    const { results } = await db
      .prepare(
        // Colonnes renommées : celles de la carte (note de l'œuvre, critique…) porteraient le même nom.
        `SELECT x.item_id AS x_id, x.kind AS x_kind, x.season AS x_season, x.rating AS x_rating, x.review AS x_review, x.logged_at AS x_at, ${CARD_COLUMNS_SQL} FROM (
           SELECT 'l' || p.id AS item_id, 'log' AS kind, NULL AS season, p.rating, p.review, CASE WHEN p.undated = 1 THEN NULL ELSE p.logged_at END AS logged_at,
                  p.entry_id, p.logged_at AS sort_at
           FROM progress_log p JOIN library_entries l2 ON l2.id = p.entry_id
           WHERE l2.user_id = ?1 AND l2.hidden_from_friends = 0 AND (p.rating IS NOT NULL OR (p.review IS NOT NULL AND p.review <> ''))
           UNION ALL
           SELECT 's' || r.id, 'season', r.season, r.rating, r.review, CASE WHEN r.undated = 1 THEN NULL ELSE r.logged_at END,
                  r.entry_id, COALESCE(r.logged_at, r.created_at)
           FROM season_reviews r JOIN library_entries l3 ON l3.id = r.entry_id
           WHERE l3.user_id = ?1 AND l3.hidden_from_friends = 0
         ) x JOIN library_entries l ON l.id = x.entry_id JOIN media m ON m.id = l.media_id
         WHERE ${want}
         ORDER BY x.sort_at DESC LIMIT ?2 OFFSET ?3`,
      )
      .bind(friendId, PROFILE_PAGE_SIZE + 1, (options.page - 1) * PROFILE_PAGE_SIZE)
      .all<Record<string, unknown>>();
    return results.map((row) => ({
      id: String(row.x_id),
      card: cardFromRow(row),
      kind: row.x_kind as "log" | "season",
      season: (row.x_season as number | null) ?? null,
      rating: (row.x_rating as number | null) ?? null,
      review: (row.x_review as string | null) || null,
      loggedAt: (row.x_at as string | null) ?? null,
    }));
  });
  const items = data.slice(0, PROFILE_PAGE_SIZE).map((item) => ({
    ...item,
    // Seulement ce que l'ami montre : la note sans la critique, ou l'inverse.
    rating: options.ratings ? item.rating : null,
    review: options.reviews ? item.review : null,
    card: { ...item.card, rating: options.ratings ? item.card.rating : null },
  }));
  return { items: items.filter((i) => i.rating !== null || i.review !== null), more: data.length > PROFILE_PAGE_SIZE };
}

/** Focus d'un ami (un par type, sans ses œuvres masquées). */
export async function friendFocus(db: D1Database, friendId: UserId, showRatings: boolean): Promise<LibraryCard[]> {
  const { results } = await db
    .prepare(
      `SELECT ${CARD_COLUMNS_SQL} FROM focus fo JOIN library_entries l ON l.id = fo.entry_id JOIN media m ON m.id = l.media_id
       WHERE fo.user_id = ? AND l.hidden_from_friends = 0`,
    )
    .bind(friendId)
    .all<Record<string, unknown>>();
  const cards = results.map(cardFromRow).sort((a, b) => MEDIA_TYPES.indexOf(a.type) - MEDIA_TYPES.indexOf(b.type));
  if (!showRatings) for (const c of cards) c.rating = null;
  return cards;
}
