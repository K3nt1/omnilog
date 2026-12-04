// Import AniList : la liste publique d'un compte, lue directement par le navigateur avec l'API publique d'AniList
// (aucun fichier, aucune clé). Chaque œuvre est convertie au format de l'import MyAnimeList grâce à son identifiant
// MyAnimeList : même correspondance, mêmes fiches Omnilog. Les rares œuvres sans équivalent MyAnimeList sont signalées.
import type { LibraryStatus } from "../types";
import type { MalImportItem } from "./types";

const ENDPOINT = "https://graphql.anilist.co";

const QUERY = `query ($userName: String, $type: MediaType) {
  MediaListCollection(userName: $userName, type: $type) {
    lists {
      entries {
        status
        score(format: POINT_10)
        progress
        progressVolumes
        repeat
        startedAt { year month day }
        completedAt { year month day }
        media { id idMal episodes chapters title { romaji english } }
      }
    }
  }
}`;

interface FuzzyDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

export interface AniListEntry {
  status: "CURRENT" | "PLANNING" | "COMPLETED" | "DROPPED" | "PAUSED" | "REPEATING";
  score: number | null;
  progress: number | null;
  progressVolumes: number | null;
  repeat: number | null;
  startedAt: FuzzyDate | null;
  completedAt: FuzzyDate | null;
  media: { id: number; idMal: number | null; episodes: number | null; chapters: number | null; title: { romaji: string | null; english: string | null } };
}

const STATUS: Record<AniListEntry["status"], LibraryStatus> = {
  CURRENT: "in_progress",
  REPEATING: "in_progress",
  COMPLETED: "completed",
  PAUSED: "on_hold",
  DROPPED: "dropped",
  PLANNING: "planned",
};

/** Date complète seulement (AAAA-MM-JJ) : AniList permet « 2023 » ou « 2023-05 » seuls. */
const toDate = (d: FuzzyDate | null) =>
  d?.year && d.month && d.day ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : null;

export interface AniListSummary {
  items: MalImportItem[];
  /** Œuvres sans identifiant MyAnimeList (introuvables dans Omnilog). */
  withoutMal: string[];
}

/** Entrées AniList → éléments de l'import MyAnimeList (une œuvre présente dans deux listes n'est gardée qu'une fois). */
export function aniListToMal(kind: "anime" | "manga", entries: AniListEntry[]): AniListSummary {
  const items = new Map<string, MalImportItem>();
  const withoutMal: string[] = [];
  for (const e of entries) {
    const title = e.media.title.english || e.media.title.romaji || `AniList ${e.media.id}`;
    const status = STATUS[e.status];
    if (!status) continue;
    if (!e.media.idMal) {
      withoutMal.push(title);
      continue;
    }
    const key = `mal:${kind}:${e.media.idMal}`;
    if (items.has(key)) continue;
    const score = e.score && e.score >= 1 ? Math.min(10, Math.round(e.score)) : null;
    const total = kind === "anime" ? e.media.episodes : e.media.chapters;
    items.set(key, {
      key,
      kind,
      malId: String(e.media.idMal),
      title,
      status,
      score,
      progress: e.progress ?? 0,
      ...(kind === "manga" ? { volumes: e.progressVolumes ?? 0 } : {}),
      total: total && total > 0 ? total : null,
      startDate: toDate(e.startedAt),
      finishDate: toDate(e.completedAt),
    });
  }
  return { items: [...items.values()], withoutMal: [...new Set(withoutMal)] };
}

/** Lit les listes animés et mangas d'un compte AniList (2 requêtes). */
export async function fetchAniList(userName: string, fetcher: typeof fetch = fetch): Promise<AniListSummary> {
  const name = userName.trim();
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(name)) throw new Error("Pseudo AniList invalide.");
  const result: AniListSummary = { items: [], withoutMal: [] };
  for (const kind of ["anime", "manga"] as const) {
    const res = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { userName: name, type: kind.toUpperCase() } }),
    });
    const json = (await res.json().catch(() => null)) as {
      data?: { MediaListCollection?: { lists?: { entries?: AniListEntry[] }[] } | null };
      errors?: { message?: string; status?: number }[];
    } | null;
    if (json?.errors?.length) {
      const message = json.errors[0]?.message ?? "";
      if (/private/i.test(message)) throw new Error("Cette liste AniList est privée : rends-la publique le temps de l'import, dans les réglages de ton compte AniList.");
      if (/not found|User not found/i.test(message) || json.errors[0]?.status === 404) throw new Error(`Aucun compte AniList « ${name} ».`);
      if (res.status === 429) throw new Error("AniList limite le nombre de demandes : réessaie dans une minute.");
      throw new Error(`AniList : ${message || "erreur"}`);
    }
    if (!res.ok || !json?.data) throw new Error(`AniList ne répond pas (HTTP ${res.status}) : réessaie un peu plus tard.`);
    const entries = (json.data.MediaListCollection?.lists ?? []).flatMap((l) => l.entries ?? []);
    const part = aniListToMal(kind, entries);
    result.items.push(...part.items);
    result.withoutMal.push(...part.withoutMal);
  }
  return result;
}
