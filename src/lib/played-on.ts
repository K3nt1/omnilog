// « Joué sur » (v1.3, migration 0042) : plateformes où un jeu a été joué, à côté de « Je l'ai sur » (game_ownership).
// Une simple liste : on peut avoir joué sur une console sans y posséder le jeu (démo, chez un ami…).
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
