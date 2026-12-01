// Tâche programmée (toutes les 15 minutes, voir wrangler.jsonc et custom-worker.ts), pour tous les comptes :
// 1. rappels dus de chaque compte, à l'heure de son fuseau (quête du jour, rappels sur une œuvre, rappels libres) → messages + notification ;
// 2. une fois par heure, rafraîchissement des prochaines sorties des œuvres en diffusion
//    (nouveaux épisodes, chapitres, saisons) ;
// 3. aux autres quarts d'heure, nouveautés lentes : plateformes, saisons des séries terminées, suites, DLC.
// 4. nouvelles demandes d'accès → notification à l'administrateur ;
// 5. chaque jour, consommation des API de plus de 3 mois regroupée par mois.
// Plan gratuit : 10 ms de CPU et 50 appels sortants par exécution, d'où des petits lots.
import { rollUpUsage, withUsage } from "./api-usage";
import { localNow, minutesOf } from "./local-time";
import { checkDueNews } from "./news";
import { pushConfigured, queueMessage, wakeDevices, type PushEnv } from "./push";
import { refreshUpcomingReleases } from "./fiche-actions";
import { refreshDueReleases } from "./release";
import { dailyQuestMessage, isDue, listReminders, reminderMessage } from "./reminders";
import { getSettings } from "./settings";
import { notifyNewSignups } from "./signup";
import { pruneSourceCache } from "./source-cache";
import { asUserId, type UserId } from "./user";

export interface CronReport {
  sent: number;
  devices: number;
  refreshed: number;
  /** Œuvres vérifiées pour les nouveautés lentes (plateformes, saisons, suites, DLC). */
  checked: number;
  /** Films et jeux à venir relus chez leur source (dates de sortie). */
  upcoming: number;
  /** Notification « ton bilan est prêt » envoyée à au moins un compte (31 décembre, 16 h). */
  bilan: boolean;
}

/** Le 31 décembre à partir de 16 h (heure locale du compte), une seule fois par compte : « Ton bilan est prêt ». */
export async function sendBilanNotice(env: CloudflareEnv & PushEnv, userId: UserId, at = new Date()): Promise<boolean> {
  const { timezone } = await getSettings(env.DB, userId);
  const now = localNow(timezone, at);
  if (!now.date.endsWith("-12-31") || minutesOf(now.time) < 16 * 60) return false;
  const year = now.date.slice(0, 4);
  // Marqueur dans source_cache : déjà envoyé cette année ? (INSERT OR IGNORE : une seule exécution gagne.)
  const marker = await env.DB.prepare("INSERT OR IGNORE INTO source_cache (key, body, fetched_at) VALUES (?, '1', ?)")
    .bind(`bilan-notif:${year}:u${userId}`, at.toISOString())
    .run();
  if (!marker.meta.changes) return false;
  await queueMessage(env.DB, userId, { title: `🎁 Ton bilan ${year} est prêt`, body: "Tes heures, ton top, tes records… et ton image à partager.", url: `/bilan/${year}`, tag: "bilan" });
  if (pushConfigured(env)) await wakeDevices(env, userId);
  return true;
}

/** Envoie les rappels dus maintenant pour un compte ; renvoie le nombre de messages créés. */
export async function sendDueReminders(env: CloudflareEnv & PushEnv, userId: UserId, at = new Date()): Promise<{ sent: number; devices: number }> {
  const { timezone } = await getSettings(env.DB, userId);
  const now = localNow(timezone, at);
  // Un rappel déjà coché « Fait » ou « Passer » aujourd'hui (avant son heure) n'est pas envoyé.
  const due = (await listReminders(env.DB, userId, now.date)).filter((r) => r.todayStatus === null && isDue(r, now, timezone));
  if (due.length === 0) return { sent: 0, devices: 0 };
  for (const r of due) {
    const message =
      r.kind === "daily_quest" ? { ...(await dailyQuestMessage(env.DB, userId, r.lastSentAt)), tag: "quete-du-jour" } : await reminderMessage(env.DB, r);
    await queueMessage(env.DB, userId, message);
  }
  // Marqués envoyés même sans appareil abonné : ils restent visibles sur la page Aujourd'hui.
  await env.DB.prepare(`UPDATE reminders SET last_sent_at = ? WHERE id IN (${due.map(() => "?").join(", ")})`)
    .bind(at.toISOString(), ...due.map((r) => r.id))
    .run();
  const devices = pushConfigured(env) ? await wakeDevices(env, userId) : 0;
  return { sent: due.length, devices };
}

/** Comptes qui ont au moins un rappel actif (les autres n'ont rien à recevoir). */
async function usersWithReminders(db: D1Database): Promise<UserId[]> {
  const { results } = await db.prepare("SELECT DISTINCT user_id AS id FROM reminders WHERE is_active = 1").all<{ id: number }>();
  return results.map((r) => asUserId(r.id));
}

export async function runScheduled(env: CloudflareEnv & PushEnv, at = new Date()): Promise<CronReport> {
  let sent = 0;
  let devices = 0;
  for (const userId of await usersWithReminders(env.DB)) {
    try {
      const result = await sendDueReminders(env, userId, at);
      sent += result.sent;
      devices += result.devices;
    } catch (error) {
      // Un compte en échec n'empêche pas les autres.
      console.error("Rappels en échec", userId, error);
    }
  }
  // Nouvelles demandes d'accès : l'administrateur est prévenu (une lecture par l'index, aucune s'il n'y en a pas).
  for (const admin of await notifyNewSignups(env.DB)) {
    try {
      devices += await wakeDevices(env, asUserId(admin));
    } catch (error) {
      console.error("Réveil de l'administrateur en échec", error);
    }
  }
  // Seulement autour du 31 décembre (quel que soit le fuseau) : aucune lecture le reste de l'année.
  const aroundNewYear = (at.getUTCMonth() === 11 && at.getUTCDate() >= 30) || (at.getUTCMonth() === 0 && at.getUTCDate() === 1);
  let bilan = false;
  if (aroundNewYear) {
    const { results } = await env.DB.prepare("SELECT id FROM users").all<{ id: number }>();
    for (const r of results) bilan = (await sendBilanNotice(env, asUserId(r.id), at)) || bilan;
  }
  // Les sorties : une fois par heure suffit (exécution de la minute 0). Le catalogue est commun à tous les comptes.
  const refreshed = at.getUTCMinutes() < 15 ? await withUsage(env.DB, null, "sorties", () => refreshDueReleases(env)) : 0;
  // Les autres exécutions (minutes 15, 30, 45) : nouveautés lentes, par petits lots (une file pour tous les comptes).
  const checked = at.getUTCMinutes() >= 15 ? await withUsage(env.DB, null, "nouveautes", () => checkDueNews(env, 8, at.getTime())) : 0;
  // Dates de sortie des films et jeux attendus : une exécution par heure (minute 15), deux œuvres au plus.
  const upcoming =
    at.getUTCMinutes() >= 15 && at.getUTCMinutes() < 30 ? await withUsage(env.DB, null, "sorties", () => refreshUpcomingReleases(env, 2, at.getTime())) : 0;
  // Consommation des API : une fois par jour (3 h UTC), le détail de plus de 3 mois est regroupé par mois.
  if (at.getUTCHours() === 3 && at.getUTCMinutes() < 15) {
    await rollUpUsage(env.DB, at).catch((error) => console.error("Regroupement de la consommation en échec", error));
  }
  // Ménage : les messages de plus de 30 jours.
  if (at.getUTCHours() === 3 && at.getUTCMinutes() < 15) {
    await env.DB.prepare("DELETE FROM push_messages WHERE created_at < ?").bind(new Date(at.getTime() - 30 * 86400_000).toISOString()).run();
    await pruneSourceCache(env.DB, 7, at.getTime());
  }
  return { sent, devices, refreshed, checked, upcoming, bilan };
}
