// Mon compte : pseudo, export des données, suppression ; liste des comptes pour l'administration.
import { usernameTaken } from "./signup";
import { OWNER_USER_ID, USERNAME_RE, type UserId } from "./user";

/** Change le pseudo (aussi : premier choix, page « Choisis ton pseudo »). */
export async function setUsername(db: D1Database, userId: UserId, value: unknown): Promise<"ok" | string> {
  const username = typeof value === "string" ? value.trim() : "";
  if (!USERNAME_RE.test(username)) return "Pseudo invalide : 3 à 20 caractères (lettres, chiffres, « _ », « - » ou « . »).";
  if (await usernameTaken(db, username, userId)) return "Ce pseudo est déjà pris.";
  try {
    await db.prepare("UPDATE users SET username = ?, display_name = ? WHERE id = ?").bind(username, username, userId).run();
  } catch {
    // Deux comptes qui prennent le même pseudo au même moment : l'index unique tranche.
    return "Ce pseudo est déjà pris.";
  }
  return "ok";
}

const parse = (value: unknown) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/** Colonnes *_json relues en objets, pour un export lisible. */
const expand = (rows: Record<string, unknown>[]) =>
  rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.endsWith("_json") ? k.slice(0, -5) : k, k.endsWith("_json") ? parse(v) : v])));

/** Toutes tes données (JSON) : compte, réglages (partage compris), bibliothèque avec l'œuvre, journal, critiques de saison, plateformes, rappels, focus, top 3, amis, commentaires et petits mots écrits, photo de profil. */
export async function exportAccount(db: D1Database, userId: UserId): Promise<Record<string, unknown>> {
  const mine = "SELECT id FROM library_entries WHERE user_id = ?1";
  const [user, entries, journal, seasons, ownership, reminders, focus, manual, tops, friends, comments, notes, photo] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT username, email, created_at, timezone, timezone_auto, watch_region, news_kinds, search_adult, default_sorts_json, privacy_json, themes_json, animations
         FROM users WHERE id = ?1`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT l.*, m.type AS media_type, m.source, m.external_id, m.title AS media_title, m.release_date
         FROM library_entries l JOIN media m ON m.id = l.media_id WHERE l.user_id = ?1 ORDER BY l.id`,
      )
      .bind(userId),
    db.prepare(`SELECT * FROM progress_log WHERE entry_id IN (${mine}) ORDER BY entry_id, logged_at`).bind(userId),
    db.prepare(`SELECT * FROM season_reviews WHERE entry_id IN (${mine}) ORDER BY entry_id, season`).bind(userId),
    db.prepare(`SELECT * FROM game_ownership WHERE entry_id IN (${mine}) ORDER BY entry_id`).bind(userId),
    db.prepare("SELECT * FROM reminders WHERE user_id = ?1 ORDER BY id").bind(userId),
    db.prepare("SELECT * FROM focus WHERE user_id = ?1").bind(userId),
    db.prepare("SELECT type, external_id, title, release_date, overview, poster_url, extra_json FROM media WHERE added_by = ?1").bind(userId),
    db.prepare("SELECT media_type, rank, entry_id FROM user_tops WHERE user_id = ?1 ORDER BY media_type, rank").bind(userId),
    db
      .prepare(
        `SELECT u.username, f.status, CASE WHEN f.requester_id = ?1 THEN 'envoyée' ELSE 'reçue' END AS demande, f.created_at, f.accepted_at
         FROM friendships f JOIN users u ON u.id = CASE WHEN f.requester_id = ?1 THEN f.addressee_id ELSE f.requester_id END
         WHERE f.requester_id = ?1 OR f.addressee_id = ?1 ORDER BY f.created_at`,
      )
      .bind(userId),
    db.prepare("SELECT log_id, season_review_id, body, created_at FROM review_comments WHERE author_id = ?1 ORDER BY id").bind(userId),
    db.prepare("SELECT entry_id, body, created_at, updated_at FROM list_notes WHERE author_id = ?1 ORDER BY id").bind(userId),
    db.prepare("SELECT mime, data AS base64, updated_at FROM avatars WHERE user_id = ?1").bind(userId),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    format: "omnilog-export-1",
    account: expand(user.results)[0] ?? null,
    library: expand(entries.results),
    journal: expand(journal.results),
    seasonReviews: seasons.results,
    ownership: ownership.results,
    reminders: expand(reminders.results),
    focus: focus.results,
    addedByMe: expand(manual.results),
    tops: tops.results,
    friends: friends.results,
    comments: comments.results,
    notes: notes.results,
    photo: photo.results[0] ?? null,
  };
}

/**
 * Supprime un compte et toutes ses données (bibliothèque, journal, rappels, notifications… : suppression en cascade).
 * Ses œuvres ajoutées à la main restent au catalogue (« ajoutée à la main par un compte supprimé »).
 * Le compte de l'administrateur d'origine (le tien) ne peut pas être supprimé. Renvoie l'email du compte supprimé.
 */
export async function deleteAccount(db: D1Database, userId: UserId): Promise<string | null> {
  if (userId === OWNER_USER_ID) return null;
  const row = await db.prepare("SELECT email FROM users WHERE id = ?").bind(userId).first<{ email: string | null }>();
  if (!row) return null;
  // Résultats gardés en cache de ce compte (« v:u3:… ») : un futur compte pourrait reprendre le même numéro.
  await db.batch([
    db.prepare("DELETE FROM source_cache WHERE key >= ? AND key < ?").bind(`v:u${userId}:`, `v:u${userId};`),
    db.prepare("DELETE FROM users WHERE id = ?").bind(userId),
  ]);
  return row.email;
}

export interface Member {
  id: number;
  username: string | null;
  email: string | null;
  isAdmin: boolean;
  createdAt: string;
  entries: number;
}

/** Comptes (administration). */
export async function listMembers(db: D1Database): Promise<Member[]> {
  const { results } = await db
    .prepare(
      `SELECT u.id, u.username, u.email, u.is_admin, u.created_at,
              (SELECT COUNT(*) FROM library_entries l WHERE l.user_id = u.id) AS entries
       FROM users u ORDER BY u.id`,
    )
    .all<{ id: number; username: string | null; email: string | null; is_admin: number; created_at: string; entries: number }>();
  return results.map((r) => ({ id: r.id, username: r.username, email: r.email, isAdmin: r.is_admin === 1, createdAt: r.created_at, entries: r.entries }));
}
