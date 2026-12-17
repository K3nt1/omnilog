// Comptes : retrouver le compte d'un email vérifié (jeton Cloudflare Access, voir access-jwt.ts).
// Sans dépendance à Next.js (testable seul) ; la requête en cours est lue dans auth.ts.
import { verifyAccessJwt, type FetchCerts } from "./access-jwt";
import { parseThemes } from "./theme";
import { asUserId, OWNER_USER_ID, type CurrentUser } from "./user";

interface UserRow {
  id: number;
  email: string | null;
  username: string | null;
  is_admin: number;
  themes_json: string | null;
  animations: number;
  tour_seen: number;
  seen_version: string | null;
  app_icon: string;
  avatar_version: number | null;
}

const toUser = (row: UserRow, email: string): CurrentUser => ({
  id: asUserId(row.id),
  email,
  username: row.username,
  isAdmin: row.is_admin === 1,
  appearance: { themes: parseThemes(row.themes_json), animations: row.animations !== 0 },
  tourSeen: row.tour_seen !== 0,
  seenVersion: row.seen_version,
  appIcon: row.app_icon === "clair" ? "clair" : "sombre",
  avatarVersion: row.avatar_version,
});

const normalizeEmail = (value: string | undefined | null) => (value ?? "").trim().toLowerCase();

/** Compte d'un email déjà vérifié ; null si aucun compte (demande d'accès pas encore acceptée). */
export async function userForEmail(db: D1Database, email: string, ownerEmail: string | undefined): Promise<CurrentUser | null> {
  const wanted = normalizeEmail(email);
  if (!wanted) return null;
  const owner = normalizeEmail(ownerEmail);
  if (owner && wanted === owner) {
    const row = await db.prepare("SELECT id, email, username, is_admin, themes_json, animations, tour_seen, seen_version, app_icon, avatar_version FROM users WHERE id = ?").bind(OWNER_USER_ID).first<UserRow>();
    if (!row) return null;
    // Ton email est noté dans ta ligne (une seule écriture, la première fois ou s'il change).
    if (row.email !== wanted) await db.prepare("UPDATE users SET email = ? WHERE id = ?").bind(wanted, OWNER_USER_ID).run();
    return toUser({ ...row, is_admin: 1 }, wanted);
  }
  const row = await db.prepare("SELECT id, email, username, is_admin, themes_json, animations, tour_seen, seen_version, app_icon, avatar_version FROM users WHERE email = ?").bind(wanted).first<UserRow>();
  return row ? toUser(row, wanted) : null;
}

/** Compte d'une requête à partir de son jeton Access (null : jeton absent, invalide, ou email sans compte). */
export async function userFromToken(
  env: Pick<CloudflareEnv, "DB" | "OWNER_EMAIL" | "ACCESS_TEAM_DOMAIN" | "ACCESS_AUD">,
  token: string | null | undefined,
  fetchCerts?: FetchCerts,
  now?: number,
): Promise<CurrentUser | null> {
  if (!token) return null;
  // Réglage incomplet : personne n'entre (jamais d'accès par défaut).
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.OWNER_EMAIL) {
    console.error("Cloudflare Access : secrets ACCESS_TEAM_DOMAIN, ACCESS_AUD ou OWNER_EMAIL manquants");
    return null;
  }
  const email = await verifyAccessJwt(token, { teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD }, fetchCerts, now);
  return email ? userForEmail(env.DB, email, env.OWNER_EMAIL) : null;
}
