// « Joué sur » (v1.3, migrations 0042 et 0044) : plateformes où un jeu a été joué, à côté de « Je l'ai sur » (game_ownership).
// On peut avoir joué sur une console sans y posséder le jeu (démo, chez un ami…), ou sur un émulateur.
import { cachedVersioned, type DataVersions } from "./data-version";
import { PLAYED_ON_EMULATED, samePlayedOn, type PlayedOn } from "./played-on-shared";
import type { UserId } from "./user";

export const PLAYED_ON_MAX = 20;

const clean = (raw: unknown, max: number): string | null | undefined => {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().replace(/\s+/g, " ");
  if (!value) return null;
  return value.length > max ? undefined : value;
};

/**
 * Liste propre : noms raccourcis, sans doublon (casse ignorée), 20 lignes au plus. null si invalide.
 * Une ligne est un nom de plateforme (« Switch ») ou { platform, emulated, device, emulator }.
 */
export function parsePlayedOn(value: unknown): PlayedOn[] | null {
  if (!Array.isArray(value) || value.length > PLAYED_ON_MAX) return null;
  const out: PlayedOn[] = [];
  for (const raw of value) {
    const item = typeof raw === "string" ? { platform: raw } : raw;
    if (!item || typeof item !== "object") return null;
    const r = item as Record<string, unknown>;
    const platform = clean(r.platform, 60);
    if (!platform) return null;
    const emulated = r.emulated === true;
    if (r.emulated !== undefined && typeof r.emulated !== "boolean") return null;
    const device = emulated ? clean(r.device, 40) : null;
    const emulator = emulated ? clean(r.emulator, 60) : null;
    if (device === undefined || emulator === undefined) return null;
    const line: PlayedOn = { platform, emulated, device, emulator };
    if (!out.some((p) => samePlayedOn(p, line))) out.push(line);
  }
  return out;
}

/** Remplace la liste « Joué sur » d'un jeu de ta bibliothèque. false si l'entrée n'est pas un de tes jeux. */
export async function setPlayedOn(db: D1Database, userId: UserId, entryId: number, list: PlayedOn[]): Promise<boolean> {
  const entry = await db.prepare("SELECT 1 AS ok FROM library_entries WHERE id = ? AND user_id = ? AND media_type = 'game'").bind(entryId, userId).first<{ ok: number }>();
  if (!entry) return false;
  const insert = db.prepare("INSERT OR IGNORE INTO game_played_on (entry_id, platform, emulated, device, emulator) VALUES (?, ?, ?, ?, ?)");
  await db.batch([
    db.prepare("DELETE FROM game_played_on WHERE entry_id = ?").bind(entryId),
    ...list.map((p) => insert.bind(entryId, p.platform, p.emulated ? 1 : 0, p.device, p.emulator)),
  ]);
  return true;
}

/** Condition SQL « joué sur » (nom de plateforme exact, casse ignorée, émulation comprise ; ou « émulateur »), sur l'entrée `l`. */
export function playedOnCondition(value: string): { sql: string; params: string[] } {
  const exists = (where: string) => `EXISTS (SELECT 1 FROM game_played_on g WHERE g.entry_id = l.id AND ${where})`;
  if (value === PLAYED_ON_EMULATED) return { sql: exists("g.emulated = 1"), params: [] };
  return { sql: exists("g.platform = ? COLLATE NOCASE"), params: [value] };
}

/** Valeurs du filtre « Joué sur » avec le nombre de jeux (plateformes, puis « émulateur »), gardées jusqu'au prochain changement de bibliothèque. */
export async function getPlayedOnFacets(db: D1Database, userId: UserId, versions: DataVersions): Promise<{ value: string; count: number }[]> {
  return cachedVersioned(db, userId, "lib:joue", [versions.library], async () => {
    const [platforms, emulated] = await db.batch<{ value: string; count: number }>([
      db
        .prepare(
          `SELECT MIN(g.platform) AS value, COUNT(DISTINCT g.entry_id) AS count
           FROM game_played_on g JOIN library_entries l ON l.id = g.entry_id
           WHERE l.user_id = ? GROUP BY g.platform COLLATE NOCASE
           ORDER BY count DESC, value COLLATE NOCASE`,
        )
        .bind(userId),
      db
        .prepare(
          `SELECT '${PLAYED_ON_EMULATED}' AS value, COUNT(DISTINCT g.entry_id) AS count
           FROM game_played_on g JOIN library_entries l ON l.id = g.entry_id
           WHERE l.user_id = ? AND g.emulated = 1`,
        )
        .bind(userId),
    ]);
    return [...platforms.results, ...emulated.results.filter((r) => r.count > 0)];
  });
}
