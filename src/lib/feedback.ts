// Réclamations et idées (migration 0027) : envoi depuis /idees, suivi dans /admin ;
// fil de réponses entre l'auteur et l'administrateur (migration 0040).
import type { UserId } from "./user";

export type FeedbackKind = "idea" | "problem";
export type FeedbackStatus = "new" | "seen" | "done" | "declined";

export const FEEDBACK_KINDS: Record<FeedbackKind, string> = { idea: "💡 Idée", problem: "⚠️ Problème" };
export const FEEDBACK_STATUSES: Record<FeedbackStatus, string> = { new: "Reçu", seen: "Vu", done: "Fait", declined: "Pas retenu" };

export interface Feedback {
  id: number;
  author: string | null;
  kind: FeedbackKind;
  title: string;
  message: string;
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string | null;
  /** Réponses, dans l'ordre. */
  messages: FeedbackMessage[];
  /** Réponse pas encore lue par celui qui regarde (l'auteur sur /idees, l'administrateur sur /admin). */
  unread: boolean;
}

export interface FeedbackMessage {
  id: number;
  fromAdmin: boolean;
  /** Pseudo de l'auteur du message (null : compte supprimé). Côté auteur, l'administrateur est signé « Admin ». */
  author: string | null;
  body: string;
  createdAt: string;
}

/** Signature des réponses de l'administrateur. */
export const ADMIN_SIGNATURE = "Admin";
/** Réponses par compte et par jour au plus. */
export const MESSAGES_PER_DAY = 30;
export const MESSAGE_MAX = 1000;

/** Envois par compte et par jour au plus (anti-erreur : un bouton cliqué en boucle). */
export const FEEDBACK_PER_DAY = 10;

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max + 1) : "";

/** Vérifie le formulaire : message d'erreur, ou l'envoi propre. */
export function parseFeedback(value: Record<string, unknown>): { kind: FeedbackKind; title: string; message: string } | string {
  const kind = value.kind === "problem" ? "problem" : value.kind === "idea" || value.kind === undefined ? "idea" : null;
  if (!kind) return "Type invalide.";
  const title = clean(value.title, 120).replace(/\s+/g, " ");
  const message = clean(value.message, 4000);
  if (title.length < 3) return "Donne un titre (3 caractères au moins).";
  if (title.length > 120) return "Titre trop long (120 caractères au plus).";
  if (message.length < 5) return "Écris un message (5 caractères au moins).";
  if (message.length > 4000) return "Message trop long (4 000 caractères au plus).";
  return { kind, title, message };
}

interface Row {
  id: number;
  username: string | null;
  kind: FeedbackKind;
  title: string;
  message: string;
  status: FeedbackStatus;
  created_at: string;
  updated_at: string | null;
  last_admin_at: string | null;
  last_author_at: string | null;
  author_seen_at: string | null;
  admin_seen_at: string | null;
}

interface MessageRow {
  id: number;
  feedback_id: number;
  from_admin: number;
  username: string | null;
  body: string;
  created_at: string;
}

const unseen = (last: string | null, seen: string | null) => last !== null && (seen === null || last > seen);

function toFeedback(r: Row, messages: MessageRow[], viewer: "author" | "admin"): Feedback {
  return {
    id: r.id,
    author: r.username,
    kind: r.kind,
    title: r.title,
    message: r.message,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    messages: messages
      .filter((m) => m.feedback_id === r.id)
      .map((m) => ({ id: m.id, fromAdmin: m.from_admin === 1, author: m.username, body: m.body, createdAt: m.created_at })),
    unread: viewer === "author" ? unseen(r.last_admin_at, r.author_seen_at) : unseen(r.last_author_at, r.admin_seen_at),
  };
}

/** Réponses des envois donnés. */
async function messagesOf(db: D1Database, ids: number[]): Promise<MessageRow[]> {
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT m.id, m.feedback_id, m.from_admin, u.username, m.body, m.created_at
       FROM feedback_messages m LEFT JOIN users u ON u.id = m.user_id
       WHERE m.feedback_id IN (${ids.map(() => "?").join(",")}) ORDER BY m.created_at, m.id`,
    )
    .bind(...ids)
    .all<MessageRow>();
  return results;
}

/** Enregistre un envoi et prévient les administrateurs (notification) ; renvoie leurs identifiants, ou une erreur. */
export async function createFeedback(
  db: D1Database,
  userId: UserId,
  input: { kind: FeedbackKind; title: string; message: string },
  now = new Date(),
): Promise<number[] | string> {
  const since = new Date(now.getTime() - 86400_000).toISOString();
  const recent = await db
    .prepare("SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at >= ?")
    .bind(userId, since)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= FEEDBACK_PER_DAY) return "Beaucoup d'envois aujourd'hui : réessaie demain.";
  const [, admins, author] = await db.batch<{ id?: number; username?: string | null }>([
    db.prepare("INSERT INTO feedback (user_id, kind, title, message) VALUES (?, ?, ?, ?)").bind(userId, input.kind, input.title, input.message),
    db.prepare("SELECT id FROM users WHERE is_admin = 1 AND id <> ?").bind(userId),
    db.prepare("SELECT username FROM users WHERE id = ?").bind(userId),
  ]);
  const ids = admins.results.map((a) => a.id!).filter(Boolean);
  if (ids.length > 0) {
    const name = author.results[0]?.username ?? "Un ami";
    const insert = db.prepare("INSERT INTO push_messages (user_id, title, body, url, tag) VALUES (?, ?, ?, '/admin#idees', 'idees')");
    await db.batch(ids.map((id) => insert.bind(id, `${FEEDBACK_KINDS[input.kind]} de ${name}`, input.title.slice(0, 200))));
  }
  return ids;
}

/** Tes envois, du plus récent au plus ancien, avec leur fil. */
export async function listMyFeedback(db: D1Database, userId: UserId): Promise<Feedback[]> {
  const { results } = await db
    .prepare(
      `SELECT f.*, u.username FROM feedback f LEFT JOIN users u ON u.id = f.user_id
       WHERE f.user_id = ? ORDER BY COALESCE(f.last_admin_at, f.created_at) DESC, f.id DESC LIMIT 100`,
    )
    .bind(userId)
    .all<Row>();
  const messages = await messagesOf(db, results.map((r) => r.id));
  return results.map((r) => toFeedback(r, messages, "author"));
}

/** Administration : à traiter (reçus, vus) d'abord, puis les 30 derniers traités. */
export async function listAllFeedback(db: D1Database): Promise<{ open: Feedback[]; closed: Feedback[] }> {
  const [open, closed] = await db.batch<Row>([
    db.prepare(
      `SELECT f.*, u.username FROM feedback f LEFT JOIN users u ON u.id = f.user_id
       WHERE f.status IN ('new', 'seen') ORDER BY f.status = 'seen', f.created_at, f.id`,
    ),
    db.prepare(
      `SELECT f.*, u.username FROM feedback f LEFT JOIN users u ON u.id = f.user_id
       WHERE f.status IN ('done', 'declined') ORDER BY f.updated_at DESC LIMIT 30`,
    ),
  ]);
  const messages = await messagesOf(db, [...open.results, ...closed.results].map((r) => r.id));
  return {
    open: open.results.map((r) => toFeedback(r, messages, "admin")),
    closed: closed.results.map((r) => toFeedback(r, messages, "admin")),
  };
}

/** Administration : change l'état d'un envoi. */
export async function updateFeedback(db: D1Database, id: number, status: FeedbackStatus): Promise<boolean> {
  const result = await db
    .prepare("UPDATE feedback SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
    .bind(status, id)
    .run();
  return result.meta.changes > 0;
}

/**
 * Réponse dans le fil d'un envoi, par son auteur ou par un administrateur (qui n'en est pas l'auteur).
 * L'autre côté est prévenu (notification) ; une réponse de l'auteur rouvre un envoi « Fait » ou « Pas retenu » (→ « Vu »).
 * Renvoie les comptes à réveiller, ou un message d'erreur.
 */
export async function addFeedbackMessage(
  db: D1Database,
  user: { id: UserId; isAdmin: boolean },
  feedbackId: number,
  text: unknown,
  now = new Date(),
): Promise<{ notify: number[] } | { error: string; status: number }> {
  const body = clean(text, MESSAGE_MAX);
  if (body.length === 0) return { error: "Écris une réponse.", status: 400 };
  if (body.length > MESSAGE_MAX) return { error: `Réponse trop longue (${MESSAGE_MAX.toLocaleString("fr-FR")} caractères au plus).`, status: 400 };
  const f = await db.prepare("SELECT id, user_id, title, status FROM feedback WHERE id = ?").bind(feedbackId).first<{ id: number; user_id: number | null; title: string; status: FeedbackStatus }>();
  const isAuthor = f?.user_id === user.id;
  if (!f || (!isAuthor && !user.isAdmin)) return { error: "Envoi introuvable.", status: 404 };
  const since = new Date(now.getTime() - 86400_000).toISOString();
  const recent = await db.prepare("SELECT COUNT(*) AS n FROM feedback_messages WHERE user_id = ? AND created_at >= ?").bind(user.id, since).first<{ n: number }>();
  if ((recent?.n ?? 0) >= MESSAGES_PER_DAY) return { error: "Beaucoup de réponses aujourd'hui : réessaie demain.", status: 429 };

  const at = now.toISOString();
  const fromAdmin = !isAuthor;
  const statements = [
    db.prepare("INSERT INTO feedback_messages (feedback_id, user_id, from_admin, body, created_at) VALUES (?, ?, ?, ?, ?)").bind(f.id, user.id, fromAdmin ? 1 : 0, body, at),
    fromAdmin
      ? db.prepare("UPDATE feedback SET last_admin_at = ?, admin_seen_at = ?, status = CASE status WHEN 'new' THEN 'seen' ELSE status END WHERE id = ?").bind(at, at, f.id)
      : db
          .prepare(
            `UPDATE feedback SET last_author_at = ?, author_seen_at = ?,
               status = CASE WHEN status IN ('done', 'declined') THEN 'seen' ELSE status END,
               updated_at = CASE WHEN status IN ('done', 'declined') THEN ? ELSE updated_at END WHERE id = ?`,
          )
          .bind(at, at, at, f.id),
  ];
  // Qui prévenir : l'auteur (réponse de l'administrateur), sinon les administrateurs.
  let notify: number[] = [];
  if (fromAdmin) {
    if (f.user_id !== null) notify = [f.user_id];
  } else {
    const { results } = await db.prepare("SELECT id FROM users WHERE is_admin = 1 AND id <> ?").bind(user.id).all<{ id: number }>();
    notify = results.map((r) => r.id);
  }
  if (notify.length > 0) {
    const author = fromAdmin ? ADMIN_SIGNATURE : ((await db.prepare("SELECT username FROM users WHERE id = ?").bind(user.id).first<{ username: string | null }>())?.username ?? "L'auteur");
    const insert = db.prepare("INSERT INTO push_messages (user_id, title, body, url, tag) VALUES (?, ?, ?, ?, 'idees')");
    const url = fromAdmin ? `/idees#idee-${f.id}` : `/admin#idee-${f.id}`;
    for (const id of notify) statements.push(insert.bind(id, `${author} a répondu : ${f.title}`.slice(0, 120), body.slice(0, 200), url));
  }
  await db.batch(statements);
  return { notify };
}

/** L'auteur a lu ses fils (page /idees) / l'administrateur a lu les siens (page /admin). */
export async function markFeedbackSeen(db: D1Database, viewer: { userId: UserId } | "admin", now = new Date()): Promise<void> {
  const at = now.toISOString();
  if (viewer === "admin") {
    await db.prepare("UPDATE feedback SET admin_seen_at = ? WHERE last_author_at IS NOT NULL AND (admin_seen_at IS NULL OR admin_seen_at < last_author_at)").bind(at).run();
  } else {
    await db
      .prepare("UPDATE feedback SET author_seen_at = ? WHERE user_id = ? AND last_admin_at IS NOT NULL AND (author_seen_at IS NULL OR author_seen_at < last_admin_at)")
      .bind(at, viewer.userId)
      .run();
  }
}

/** Pastilles : réponses non lues de l'administrateur sur tes envois ; pour un administrateur, envois à traiter (reçus ou avec une réponse non lue). */
export async function feedbackBadges(db: D1Database, user: { id: UserId; isAdmin: boolean }): Promise<{ mine: number; admin: number }> {
  const mine = await db
    .prepare("SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND last_admin_at IS NOT NULL AND (author_seen_at IS NULL OR author_seen_at < last_admin_at)")
    .bind(user.id)
    .first<{ n: number }>();
  const admin = user.isAdmin
    ? await db
        .prepare(
          `SELECT COUNT(*) AS n FROM feedback WHERE (user_id IS NULL OR user_id <> ?) AND (status = 'new'
             OR (last_author_at IS NOT NULL AND (admin_seen_at IS NULL OR admin_seen_at < last_author_at)))`,
        )
        .bind(user.id)
        .first<{ n: number }>()
    : null;
  return { mine: mine?.n ?? 0, admin: admin?.n ?? 0 };
}

export const isFeedbackStatus = (v: unknown): v is FeedbackStatus => typeof v === "string" && v in FEEDBACK_STATUSES;
