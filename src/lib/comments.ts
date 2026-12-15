// Commentaires sous les critiques et « petits mots » sur les listes et les œuvres en cours (v0.15, PR 3).
// Qui peut lire et écrire est vérifié ici, à chaque appel : l'auteur de la critique (ou le propriétaire de la liste)
// et ses amis, si l'œuvre n'est pas masquée et s'il partage ses critiques (ou cette liste).
import { htmlToPlain, isBlankRich, sanitizeRich } from "./rich-text";
import { relationOf } from "./friends";
import { parsePrivacy, profileHref } from "./friends-shared";
import { ficheHref } from "./labels";
import type { LibraryStatus, MediaType } from "./types";
import { asUserId, type UserId } from "./user";

export const COMMENT_MAX = 1000;
export const NOTE_MAX = 500;
/** Commentaires et petits mots par compte et par jour, au plus. */
const DAILY_LIMIT = 100;

export class CommentError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Critique commentée : « l12 » (ligne du journal) ou « s3 » (critique de saison). */
export interface ReviewTarget {
  kind: "log" | "season";
  id: number;
}

export const targetKey = (t: ReviewTarget) => `${t.kind === "log" ? "l" : "s"}${t.id}`;

export function parseTarget(value: unknown): ReviewTarget | null {
  const match = typeof value === "string" ? /^([ls])([1-9]\d{0,15})$/.exec(value) : null;
  return match ? { kind: match[1] === "l" ? "log" : "season", id: Number(match[2]) } : null;
}

/** Texte enrichi nettoyé (gras, italique, souligné, barré), mise en forme comprise dans la limite ; null s'il est vide ou trop long. */
const clean = (body: unknown, max: number): string | null => {
  if (typeof body !== "string") return null;
  const text = sanitizeRich(body.replace(/\r\n/g, "\n"));
  return !isBlankRich(text) && text.length <= max ? text : null;
};

interface ReviewInfo {
  ownerId: UserId;
  ownerName: string;
  entryId: number;
  title: string;
  type: MediaType;
  externalId: string | null;
  season: number | null;
}

/** La critique, si tu peux la voir (et donc la commenter) ; null sinon. */
async function reviewAccess(db: D1Database, me: UserId, target: ReviewTarget): Promise<ReviewInfo | null> {
  const table = target.kind === "log" ? "progress_log" : "season_reviews";
  const row = await db
    .prepare(
      `SELECT l.user_id, u.username, u.privacy_json, l.id AS entry_id, l.hidden_from_friends, m.title, m.type, m.external_id,
              ${target.kind === "season" ? "r.season" : "NULL"} AS season
       FROM ${table} r JOIN library_entries l ON l.id = r.entry_id JOIN users u ON u.id = l.user_id JOIN media m ON m.id = l.media_id
       WHERE r.id = ? AND r.review IS NOT NULL AND r.review <> ''`,
    )
    .bind(target.id)
    .first<{
      user_id: number;
      username: string | null;
      privacy_json: string | null;
      entry_id: number;
      hidden_from_friends: number;
      title: string;
      type: MediaType;
      external_id: string | null;
      season: number | null;
    }>();
  if (!row || !row.username) return null;
  const ownerId = asUserId(row.user_id);
  if (ownerId !== me) {
    if (row.hidden_from_friends === 1 || !parsePrivacy(row.privacy_json).reviews) return null;
    if ((await relationOf(db, me, ownerId)).relation !== "friend") return null;
  }
  return { ownerId, ownerName: row.username, entryId: row.entry_id, title: row.title, type: row.type, externalId: row.external_id, season: row.season };
}

export interface ReviewComment {
  id: number;
  author: string | null;
  body: string;
  createdAt: string;
  mine: boolean;
  /** Tu peux le supprimer : c'est le tien, ou il est sous ta critique. */
  canDelete: boolean;
}

const targetColumn = (t: ReviewTarget) => (t.kind === "log" ? "log_id" : "season_review_id");

/** Commentaires d'une critique, du plus ancien au plus récent. */
export async function listComments(db: D1Database, me: UserId, target: ReviewTarget): Promise<ReviewComment[]> {
  const review = await reviewAccess(db, me, target);
  if (!review) throw new CommentError("Critique introuvable.", 404);
  const { results } = await db
    .prepare(
      `SELECT c.id, c.author_id, u.username, c.body, c.created_at FROM review_comments c JOIN users u ON u.id = c.author_id
       WHERE c.${targetColumn(target)} = ? ORDER BY c.id`,
    )
    .bind(target.id)
    .all<{ id: number; author_id: number; username: string | null; body: string; created_at: string }>();
  return results.map((r) => ({
    id: r.id,
    author: r.username,
    body: r.body,
    createdAt: r.created_at,
    mine: r.author_id === me,
    canDelete: r.author_id === me || review.ownerId === me,
  }));
}

async function underDailyLimit(db: D1Database, me: UserId): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM review_comments WHERE author_id = ?1 AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day'))
            + (SELECT COUNT(*) FROM list_notes WHERE author_id = ?1 AND updated_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')) AS n`,
    )
    .bind(me)
    .first<{ n: number }>();
  return (row?.n ?? 0) < DAILY_LIMIT;
}

const push = (db: D1Database, to: UserId, title: string, body: string, url: string) =>
  db.prepare("INSERT INTO push_messages (user_id, title, body, url, tag) VALUES (?, ?, ?, ?, 'amis')").bind(to, title, body, url);

const excerpt = (text: string, max = 120) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text);

/**
 * Commente une critique. Préviens l'auteur de la critique et ceux qui l'ont déjà commentée (sauf toi).
 * Renvoie les comptes à réveiller.
 */
export async function addComment(db: D1Database, me: UserId, myName: string, target: ReviewTarget, body: unknown): Promise<{ comment: ReviewComment; notify: UserId[] }> {
  const text = clean(body, COMMENT_MAX);
  if (!text) throw new CommentError(`Écris entre 1 et ${COMMENT_MAX} caractères.`, 400);
  const review = await reviewAccess(db, me, target);
  if (!review) throw new CommentError("Critique introuvable.", 404);
  if (!(await underDailyLimit(db, me))) throw new CommentError("Beaucoup de messages aujourd'hui : réessaie demain.", 429);
  const column = targetColumn(target);
  const inserted = await db
    .prepare(`INSERT INTO review_comments (${column}, author_id, body) VALUES (?, ?, ?) RETURNING id, created_at`)
    .bind(target.id, me, text)
    .first<{ id: number; created_at: string }>();
  const { results } = await db
    .prepare(`SELECT DISTINCT author_id FROM review_comments WHERE ${column} = ? AND author_id <> ?`)
    .bind(target.id, me)
    .all<{ author_id: number }>();
  const notify = [...new Set([review.ownerId, ...results.map((r) => asUserId(r.author_id))])].filter((id) => id !== me);
  // L'auteur retrouve sa critique sur sa fiche (journal) ; les autres, sur son profil.
  const anchor = `#c-${targetKey(target)}`;
  const urlFor = (to: UserId) =>
    to === review.ownerId ? `${ficheHref(review.type, review.externalId)}${anchor}` : `${profileHref(review.ownerName)}?onglet=critiques&oeuvre=${review.entryId}${anchor}`;
  const what = review.season !== null ? `${review.title} (saison ${review.season})` : review.title;
  if (notify.length > 0) {
    await db.batch(
      notify.map((to) =>
        push(
          db,
          to,
          to === review.ownerId ? `${myName} a commenté ta critique` : `${myName} a répondu sur ${what}`,
          `${to === review.ownerId ? `${what} : ` : ""}${excerpt(htmlToPlain(text))}`,
          urlFor(to),
        ),
      ),
    );
  }
  return {
    comment: { id: inserted!.id, author: myName, body: text, createdAt: inserted!.created_at, mine: true, canDelete: true },
    notify,
  };
}

/** Supprime un commentaire : le tien, ou un commentaire sous ta critique. */
export async function deleteComment(db: D1Database, me: UserId, commentId: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT c.author_id, COALESCE(lp.user_id, ls.user_id) AS owner_id
       FROM review_comments c
       LEFT JOIN progress_log p ON p.id = c.log_id LEFT JOIN library_entries lp ON lp.id = p.entry_id
       LEFT JOIN season_reviews r ON r.id = c.season_review_id LEFT JOIN library_entries ls ON ls.id = r.entry_id
       WHERE c.id = ?`,
    )
    .bind(commentId)
    .first<{ author_id: number; owner_id: number | null }>();
  if (!row || (row.author_id !== me && row.owner_id !== me)) return false;
  await db.prepare("DELETE FROM review_comments WHERE id = ?").bind(commentId).run();
  return true;
}

// ---------- Petits mots ----------

export interface ListNote {
  id: number;
  author: string | null;
  body: string;
  updatedAt: string;
  mine: boolean;
  canDelete: boolean;
}

/** Statuts où l'on peut laisser un petit mot : watchlist / backlog, envies, en cours. */
export const NOTE_STATUSES: LibraryStatus[] = ["planned", "wishlist", "in_progress"];

interface EntryInfo {
  ownerId: UserId;
  ownerName: string;
  status: LibraryStatus;
  title: string;
  type: MediaType;
  externalId: string | null;
}

/** L'œuvre, si tu peux en voir les petits mots : la tienne, ou celle d'un ami dans une liste qu'il partage. */
async function noteAccess(db: D1Database, me: UserId, entryId: number): Promise<EntryInfo | null> {
  const row = await db
    .prepare(
      `SELECT l.user_id, u.username, u.privacy_json, l.list_status AS status, l.hidden_from_friends, m.title, m.type, m.external_id
       FROM library_entries l JOIN users u ON u.id = l.user_id JOIN media m ON m.id = l.media_id WHERE l.id = ?`,
    )
    .bind(entryId)
    .first<{
      user_id: number;
      username: string | null;
      privacy_json: string | null;
      status: LibraryStatus;
      hidden_from_friends: number;
      title: string;
      type: MediaType;
      external_id: string | null;
    }>();
  if (!row || !row.username) return null;
  const ownerId = asUserId(row.user_id);
  if (ownerId !== me) {
    const privacy = parsePrivacy(row.privacy_json);
    const shared = row.status === "planned" ? privacy.lists : row.status === "wishlist" ? privacy.wishlist : privacy.library;
    if (row.hidden_from_friends === 1 || !shared) return null;
    if ((await relationOf(db, me, ownerId)).relation !== "friend") return null;
  }
  return { ownerId, ownerName: row.username, status: row.status, title: row.title, type: row.type, externalId: row.external_id };
}

/**
 * Petits mots laissés sur une œuvre, les plus anciens d'abord (sans contrôle : à n'appeler que pour une œuvre que tu vois,
 * la tienne — `ownerIsMe` — ou celle d'un ami).
 */
export async function notesFor(db: D1Database, me: UserId, entryId: number, ownerIsMe: boolean): Promise<ListNote[]> {
  const { results } = await db
    .prepare(
      `SELECT n.id, n.author_id, u.username, n.body, n.updated_at FROM list_notes n JOIN users u ON u.id = n.author_id
       WHERE n.entry_id = ? ORDER BY n.created_at, n.id`,
    )
    .bind(entryId)
    .all<{ id: number; author_id: number; username: string | null; body: string; updated_at: string }>();
  return results.map((r) => ({
    id: r.id,
    author: r.username,
    body: r.body,
    updatedAt: r.updated_at,
    mine: r.author_id === me,
    canDelete: r.author_id === me || ownerIsMe,
  }));
}

/**
 * Laisse (ou change) ton petit mot sur une œuvre de la watchlist, du backlog, des envies ou en cours d'un ami ; texte vide : le retire.
 * Prévient l'ami. Renvoie le compte à réveiller.
 */
export async function setNote(db: D1Database, me: UserId, myName: string, entryId: number, body: unknown): Promise<{ notify: UserId | null }> {
  const entry = await noteAccess(db, me, entryId);
  if (!entry) throw new CommentError("Œuvre introuvable.", 404);
  if (entry.ownerId === me) throw new CommentError("Les petits mots sont pour tes amis.", 400);
  if (typeof body === "string" && body.trim() === "") {
    await db.prepare("DELETE FROM list_notes WHERE entry_id = ? AND author_id = ?").bind(entryId, me).run();
    return { notify: null };
  }
  const text = clean(body, NOTE_MAX);
  if (!text) throw new CommentError(`Écris entre 1 et ${NOTE_MAX} caractères.`, 400);
  if (!NOTE_STATUSES.includes(entry.status)) throw new CommentError("Les petits mots se laissent sur une œuvre à voir, à lire, à jouer, en envie ou en cours.", 400);
  if (!(await underDailyLimit(db, me))) throw new CommentError("Beaucoup de messages aujourd'hui : réessaie demain.", 429);
  await db.batch([
    db
      .prepare(
        `INSERT INTO list_notes (entry_id, author_id, body) VALUES (?, ?, ?)
         ON CONFLICT (entry_id, author_id) DO UPDATE SET body = excluded.body, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .bind(entryId, me, text),
    push(db, entry.ownerId, `${myName} t'a laissé un mot`, `${entry.title} : ${excerpt(htmlToPlain(text))}`, `${ficheHref(entry.type, entry.externalId)}#petits-mots`),
  ]);
  return { notify: entry.ownerId };
}

/** Supprime un petit mot : le tien, ou un mot laissé sur ton œuvre. */
export async function deleteNote(db: D1Database, me: UserId, noteId: number): Promise<boolean> {
  const row = await db
    .prepare("SELECT n.author_id, l.user_id AS owner_id FROM list_notes n JOIN library_entries l ON l.id = n.entry_id WHERE n.id = ?")
    .bind(noteId)
    .first<{ author_id: number; owner_id: number }>();
  if (!row || (row.author_id !== me && row.owner_id !== me)) return false;
  await db.prepare("DELETE FROM list_notes WHERE id = ?").bind(noteId).run();
  return true;
}
