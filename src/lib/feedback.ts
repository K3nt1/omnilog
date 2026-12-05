// Réclamations et idées (migration 0027) : envoi depuis /idees, suivi dans /admin.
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
  reply: string | null;
  createdAt: string;
  updatedAt: string | null;
}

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
  reply: string | null;
  created_at: string;
  updated_at: string | null;
}

const toFeedback = (r: Row): Feedback => ({
  id: r.id,
  author: r.username,
  kind: r.kind,
  title: r.title,
  message: r.message,
  status: r.status,
  reply: r.reply,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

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

/** Tes envois, du plus récent au plus ancien. */
export async function listMyFeedback(db: D1Database, userId: UserId): Promise<Feedback[]> {
  const { results } = await db
    .prepare(
      `SELECT f.*, u.username FROM feedback f LEFT JOIN users u ON u.id = f.user_id
       WHERE f.user_id = ? ORDER BY f.created_at DESC, f.id DESC LIMIT 100`,
    )
    .bind(userId)
    .all<Row>();
  return results.map(toFeedback);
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
  return { open: open.results.map(toFeedback), closed: closed.results.map(toFeedback) };
}

/** Administration : change l'état d'un envoi et, si donné, le mot de réponse (null : effacé). */
export async function updateFeedback(db: D1Database, id: number, status: FeedbackStatus, reply: string | null | undefined): Promise<boolean> {
  const text = reply === undefined ? undefined : reply === null ? null : clean(reply, 1000) || null;
  const result = await db
    .prepare(
      `UPDATE feedback SET status = ?, reply = CASE WHEN ? THEN ? ELSE reply END,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    )
    .bind(status, text !== undefined ? 1 : 0, text ?? null, id)
    .run();
  return result.meta.changes > 0;
}

export const isFeedbackStatus = (v: unknown): v is FeedbackStatus => typeof v === "string" && v in FEEDBACK_STATUSES;
