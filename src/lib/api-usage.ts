// Consommation des API (migration 0025) : chaque vrai appel à une source (hors cache) est compté pour le compte qui l'a
// provoqué et la raison (recherche, fiche, import…), puis enregistré en une seule écriture à la fin de la requête.
// Le compte et la raison suivent la requête grâce à AsyncLocalStorage (fourni à Next.js par OpenNext) ; sans lui,
// le compte en cours est gardé le temps de la requête (une requête à la fois : approximation suffisante ici).
import type { UserId } from "./user";

export const USAGE_REASONS = {
  recherche: "Recherche",
  fiche: "Fiche",
  ajout: "Ajout à la bibliothèque",
  import: "Import",
  rafraichissement: "Rafraîchissement d'une fiche",
  images: "Choix d'image",
  saisons: "Épisodes d'une saison",
  numeros: "Numéros de comics",
  tomes: "Tomes d'un manga",
  suggestions: "« Tu pourrais aussi aimer »",
  progression: "Progression",
  correction: "« C'est celui-ci »",
  nouveautes: "Nouveautés",
  sorties: "Prochaines sorties",
  autre: "Autre",
} as const;
export type UsageReason = keyof typeof USAGE_REASONS;

/** Compte « Omnilog » : tâches programmées. */
export const SYSTEM_USER = 0;
/** Durée du détail par jour, avant regroupement par mois. */
export const USAGE_DETAIL_DAYS = 90;

interface UsageContext {
  userId: number;
  reason: UsageReason;
  counts: Map<string, number>;
}

interface Als<T> {
  run<R>(store: T, fn: () => R): R;
  getStore(): T | undefined;
}
const AlsClass = (globalThis as { AsyncLocalStorage?: new () => Als<UsageContext> }).AsyncLocalStorage;
const als: Als<UsageContext> | null = AlsClass ? new AlsClass() : null;
/** Sans AsyncLocalStorage : le contexte de la requête en cours. */
let current: UsageContext | null = null;
/** Appels hors de toute requête suivie : comptés « Omnilog / autre » à la prochaine écriture. */
const orphans = new Map<string, number>();

const contextNow = () => (als ? als.getStore() : current) ?? null;

/** Un appel réel à une source (appelé par fetchJson, à chaque requête sortante). */
export function countApiCall(source: string): void {
  const counts = contextNow()?.counts ?? orphans;
  counts.set(source, (counts.get(source) ?? 0) + 1);
}

/** Écriture : un « ajout » par (source, raison), en un seul lot. */
export function usageStatements(
  db: D1Database,
  day: string,
  entries: { userId: number; reason: string; counts: Map<string, number> }[],
): D1PreparedStatement[] {
  const upsert = db.prepare(
    `INSERT INTO api_usage (day, user_id, source, reason, calls) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (day, user_id, source, reason) DO UPDATE SET calls = calls + excluded.calls`,
  );
  return entries.flatMap((e) => [...e.counts].filter(([, n]) => n > 0).map(([source, n]) => upsert.bind(day, e.userId, source, e.reason, n)));
}

/**
 * Exécute `fn` en comptant ses appels aux sources pour ce compte (null : Omnilog) et cette raison, puis les enregistre.
 * Imbriqué dans un autre suivi : c'est le premier qui compte.
 */
export async function withUsage<T>(db: D1Database, userId: UserId | null, reason: UsageReason, fn: () => Promise<T>): Promise<T> {
  if (contextNow()) return fn();
  const context: UsageContext = { userId: userId ?? SYSTEM_USER, reason, counts: new Map() };
  try {
    if (als) return await als.run(context, fn);
    current = context;
    return await fn();
  } finally {
    if (!als) current = null;
    const pending = [{ userId: context.userId, reason: context.reason, counts: context.counts }];
    if (orphans.size > 0) {
      pending.push({ userId: SYSTEM_USER, reason: "autre", counts: new Map(orphans) });
      orphans.clear();
    }
    const statements = usageStatements(db, new Date().toISOString().slice(0, 10), pending);
    if (statements.length > 0) {
      // Le comptage ne doit jamais faire échouer la requête.
      await db.batch(statements).catch((error) => console.error("Consommation des API non enregistrée", error));
    }
  }
}

/** Tâche programmée (une fois par jour) : le détail de plus de 3 mois est regroupé par mois, puis effacé. */
export async function rollUpUsage(db: D1Database, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - USAGE_DETAIL_DAYS * 86400_000).toISOString().slice(0, 10);
  await db.batch([
    db
      .prepare(
        `INSERT INTO api_usage_monthly (month, user_id, source, reason, calls)
         SELECT substr(day, 1, 7), user_id, source, reason, SUM(calls) FROM api_usage WHERE day < ?
         GROUP BY substr(day, 1, 7), user_id, source, reason
         ON CONFLICT (month, user_id, source, reason) DO UPDATE SET calls = calls + excluded.calls`,
      )
      .bind(cutoff),
    db.prepare("DELETE FROM api_usage WHERE day < ?").bind(cutoff),
  ]);
}

export interface UsageRow {
  userId: number;
  name: string;
  source: string;
  reason: string;
  calls: number;
}

/** Administration : appels des `days` derniers jours, par compte, source et raison. */
export async function usageSince(db: D1Database, days: number, now = new Date()): Promise<UsageRow[]> {
  const since = new Date(now.getTime() - (days - 1) * 86400_000).toISOString().slice(0, 10);
  const { results } = await db
    .prepare(
      `SELECT a.user_id, u.username, a.source, a.reason, SUM(a.calls) AS calls
       FROM api_usage a LEFT JOIN users u ON u.id = a.user_id
       WHERE a.day >= ? GROUP BY a.user_id, a.source, a.reason ORDER BY calls DESC`,
    )
    .bind(since)
    .all<{ user_id: number; username: string | null; source: string; reason: string; calls: number }>();
  return results.map((r) => ({ userId: r.user_id, name: usageName(r.user_id, r.username), source: r.source, reason: r.reason, calls: r.calls }));
}

/** Administration : total des appels par mois et par compte (12 derniers mois, détail et mois regroupés). */
export async function usageByMonth(db: D1Database): Promise<{ month: string; userId: number; name: string; calls: number }[]> {
  const { results } = await db
    .prepare(
      `SELECT t.month, t.user_id, u.username, SUM(t.calls) AS calls FROM (
         SELECT substr(day, 1, 7) AS month, user_id, calls FROM api_usage
         UNION ALL SELECT month, user_id, calls FROM api_usage_monthly
       ) t LEFT JOIN users u ON u.id = t.user_id
       GROUP BY t.month, t.user_id ORDER BY t.month DESC, calls DESC LIMIT 200`,
    )
    .all<{ month: string; user_id: number; username: string | null; calls: number }>();
  const months = [...new Set(results.map((r) => r.month))].slice(0, 12);
  return results
    .filter((r) => months.includes(r.month))
    .map((r) => ({ month: r.month, userId: r.user_id, name: usageName(r.user_id, r.username), calls: r.calls }));
}

const usageName = (userId: number, username: string | null) =>
  userId === SYSTEM_USER ? "Omnilog (tâches programmées)" : (username ?? (userId ? "compte supprimé" : "?"));

export const reasonLabel = (reason: string) => USAGE_REASONS[reason as UsageReason] ?? reason;
