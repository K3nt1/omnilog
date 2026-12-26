// « Joué sur » (v1.3, migration 0042) : plateformes où un jeu a été joué, à côté de « Je l'ai sur » (game_ownership).
// Une simple liste : on peut avoir joué sur une console sans y posséder le jeu (démo, chez un ami…).
import { cachedVersioned, type DataVersions } from "./data-version";
import type { UserId } from "./user";

export const PLAYED_ON_MAX = 20;

/** Liste propre : noms raccourcis, sans doublon (casse ignorée), 60 caractères au plus. null si invalide. */
export function parsePlayedOn(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > PLAYED_ON_MAX) return null;
  const out: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") return null;
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name || name.length > 60) return null;
    if (!out.some((p) => p.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}

/** Remplace la liste « Joué sur » d'un jeu de ta bibliothèque. false si l'entrée n'est pas un de tes jeux. */
export async function setPlayedOn(db: D1Database, userId: UserId, entryId: number, platforms: string[]): Promise<boolean> {
  const entry = await db.prepare("SELECT 1 AS ok FROM library_entries WHERE id = ? AND user_id = ? AND media_type = 'game'").bind(entryId, userId).first<{ ok: number }>();
  if (!entry) return false;
  await db.batch([
    db.prepare("DELETE FROM game_played_on WHERE entry_id = ?").bind(entryId),
    ...platforms.map((p) => db.prepare("INSERT OR IGNORE INTO game_played_on (entry_id, platform) VALUES (?, ?)").bind(entryId, p)),
  ]);
  return true;
}

/** Condition SQL « joué sur » (nom de plateforme exact, casse ignorée), sur l'entrée `l`. */
export function playedOnCondition(platform: string): { sql: string; params: string[] } {
  return { sql: "EXISTS (SELECT 1 FROM game_played_on g WHERE g.entry_id = l.id AND g.platform = ? COLLATE NOCASE)", params: [platform] };
}

/** Valeurs du filtre « Joué sur » avec le nombre de jeux, gardées jusqu'au prochain changement de bibliothèque. */
export async function getPlayedOnFacets(db: D1Database, userId: UserId, versions: DataVersions): Promise<{ value: string; count: number }[]> {
  return cachedVersioned(db, userId, "lib:joue", [versions.library], async () => {
    const { results } = await db
      .prepare(
        `SELECT MIN(g.platform) AS value, COUNT(DISTINCT g.entry_id) AS count
         FROM game_played_on g JOIN library_entries l ON l.id = g.entry_id
         WHERE l.user_id = ? GROUP BY g.platform COLLATE NOCASE
         ORDER BY count DESC, value COLLATE NOCASE`,
      )
      .bind(userId)
      .all<{ value: string; count: number }>();
    return results;
  });
}
