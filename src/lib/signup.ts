// Demandes d'accès (migration 0024) : enregistrement (page publique, Worker omnilog-demande), liste, acceptation, refus.
// Sans dépendance à Next.js : le petit Worker de la page publique l'importe aussi.
import { USERNAME_RE } from "./user";

export interface SignupInput {
  email: string;
  username: string;
  message: string | null;
}

export interface SignupRequest extends SignupInput {
  id: number;
  status: "pending" | "approved" | "refused";
  createdAt: string;
  decidedAt: string | null;
}

/** Demandes en attente au plus (au-delà : « réessaie plus tard »). Quelques amis : largement assez. */
export const MAX_PENDING = 20;
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** Vérifie le formulaire ; renvoie un message d'erreur ou la demande propre (email en minuscules). */
export function parseSignupInput(value: Record<string, unknown>): SignupInput | string {
  const email = typeof value.email === "string" ? value.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return "Adresse email invalide.";
  const username = typeof value.username === "string" ? value.username.trim() : "";
  if (!USERNAME_RE.test(username)) return "Pseudo invalide : 3 à 20 caractères (lettres, chiffres, « _ », « - » ou « . »).";
  const raw = typeof value.message === "string" ? value.message.trim().replace(/\r\n?/g, "\n") : "";
  if (raw.length > 500) return "Message trop long (500 caractères au plus).";
  return { email, username, message: raw || null };
}

/** Clé de comparaison d'un pseudo : sans majuscules, accents compris (lower() de SQLite ne connaît que l'ASCII). */
export const usernameKey = (username: string) => username.normalize("NFC").toLocaleLowerCase("fr");

/**
 * Pseudo déjà pris par un compte, ou par une demande en attente si `withPending` (sans tenir compte des majuscules).
 * `except` : le compte qui change le sien. Quelques comptes : les pseudos sont relus et comparés ici.
 */
export async function usernameTaken(db: D1Database, username: string, except?: number, withPending = false): Promise<boolean> {
  const { results } = await db
    .prepare(
      `SELECT username FROM users WHERE username IS NOT NULL AND id <> ?
       ${withPending ? "UNION ALL SELECT username FROM signup_requests WHERE status = 'pending'" : ""}`,
    )
    .bind(except ?? 0)
    .all<{ username: string }>();
  const key = usernameKey(username);
  return results.some((r) => usernameKey(r.username) === key);
}

/**
 * Enregistre une demande. Une adresse qui a déjà un compte ou une demande en attente reçoit la même réponse
 * qu'une nouvelle (« demande envoyée ») : la page ne révèle pas qui est inscrit.
 */
export async function createSignupRequest(db: D1Database, input: SignupInput, maxPending = MAX_PENDING): Promise<"ok" | string> {
  const [member, pendingSame, pending] = await db.batch([
    db.prepare("SELECT 1 AS x FROM users WHERE email = ?").bind(input.email),
    db.prepare("SELECT 1 AS x FROM signup_requests WHERE email = ? AND status = 'pending'").bind(input.email),
    db.prepare("SELECT COUNT(*) AS x FROM signup_requests WHERE status = 'pending'"),
  ]);
  if (member.results.length > 0 || pendingSame.results.length > 0) return "ok";
  if (await usernameTaken(db, input.username, undefined, true)) return "Ce pseudo est déjà pris : choisis-en un autre.";
  if (((pending.results[0] as { x: number } | undefined)?.x ?? 0) >= maxPending) {
    return "Trop de demandes en attente pour l'instant : réessaie dans quelques jours.";
  }
  // Deux envois simultanés de la même adresse : l'index unique garde le premier.
  await db
    .prepare("INSERT OR IGNORE INTO signup_requests (email, username, message) VALUES (?, ?, ?)")
    .bind(input.email, input.username, input.message)
    .run();
  return "ok";
}

interface RequestRow {
  id: number;
  email: string;
  username: string;
  message: string | null;
  status: SignupRequest["status"];
  created_at: string;
  decided_at: string | null;
}

const toRequest = (r: RequestRow): SignupRequest => ({
  id: r.id,
  email: r.email,
  username: r.username,
  message: r.message,
  status: r.status,
  createdAt: r.created_at,
  decidedAt: r.decided_at,
});

/** Demandes en attente (les plus anciennes d'abord) et les 20 dernières décidées. */
export async function listSignupRequests(db: D1Database): Promise<{ pending: SignupRequest[]; decided: SignupRequest[] }> {
  const [pending, decided] = await db.batch<RequestRow>([
    db.prepare("SELECT * FROM signup_requests WHERE status = 'pending' ORDER BY created_at"),
    db.prepare("SELECT * FROM signup_requests WHERE status <> 'pending' ORDER BY decided_at DESC LIMIT 20"),
  ]);
  return { pending: pending.results.map(toRequest), decided: decided.results.map(toRequest) };
}

export async function getPendingRequest(db: D1Database, id: number): Promise<SignupRequest | null> {
  const row = await db.prepare("SELECT * FROM signup_requests WHERE id = ? AND status = 'pending'").bind(id).first<RequestRow>();
  return row ? toRequest(row) : null;
}

/**
 * Crée le compte d'une demande acceptée (l'email doit déjà être dans le groupe Access).
 * Pseudo pris entre-temps : le compte est créé sans pseudo, la page « Choisis ton pseudo » s'ouvre à la première visite.
 */
export async function approveSignupRequest(db: D1Database, request: SignupRequest): Promise<void> {
  const username = (await usernameTaken(db, request.username)) ? null : request.username;
  await db.batch([
    db
      .prepare(
        `INSERT INTO users (display_name, email, username)
         SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = ?2)`,
      )
      .bind(username ?? request.username, request.email, username),
    db
      .prepare("UPDATE signup_requests SET status = 'approved', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
      .bind(request.id),
  ]);
}

/** Refuse une demande (aucune réponse n'est envoyée : il n'y a pas d'emails sortants). */
export async function refuseSignupRequest(db: D1Database, id: number): Promise<boolean> {
  const result = await db
    .prepare("UPDATE signup_requests SET status = 'refused', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND status = 'pending'")
    .bind(id)
    .run();
  return result.meta.changes > 0;
}

/**
 * Tâche programmée : prévient chaque administrateur des nouvelles demandes (un message par lot), une seule fois.
 * Renvoie les administrateurs prévenus (pour réveiller leurs appareils).
 */
export async function notifyNewSignups(db: D1Database): Promise<number[]> {
  const { results } = await db
    .prepare("SELECT id, username FROM signup_requests WHERE status = 'pending' AND notified = 0 ORDER BY created_at")
    .all<{ id: number; username: string }>();
  if (results.length === 0) return [];
  const { results: admins } = await db.prepare("SELECT id FROM users WHERE is_admin = 1").all<{ id: number }>();
  const names = results.map((r) => r.username).join(", ");
  const title = results.length === 1 ? "Nouvelle demande d'accès" : `${results.length} nouvelles demandes d'accès`;
  const insert = db.prepare("INSERT INTO push_messages (user_id, title, body, url, tag) VALUES (?, ?, ?, '/admin', 'demandes')");
  await db.batch([
    ...admins.map((a) => insert.bind(a.id, title, names.slice(0, 500))),
    db.prepare("UPDATE signup_requests SET notified = 1 WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(results.map((r) => r.id))),
  ]);
  return admins.map((a) => a.id);
}
