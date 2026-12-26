// « Tu pourrais aussi aimer » (v1.3) : œuvres du même type que la fiche, d'après sa source.
//   Films, séries : recommandations TMDB. Animes, mangas : recommandations des membres de MyAnimeList.
//   Jeux : « jeux similaires » d'IGDB. Comics : Comic Vine n'en a pas ; Workers AI propose des séries (et arcs)
//   liées aux personnages principaux, et seules celles retrouvées sur Comic Vine sont gardées.
// Gardé 7 jours (30 pour les comics). Le mélange avec ta bibliothèque se fait à l'affichage (pickSuggestions).
import { countApiCall } from "./api-usage";
import { cached } from "./source-cache";
import { normalizeSearch } from "./search-text";
import { getComicVineVolume, searchVolumeHits, volumeCharacters, type VolumeHit } from "./sources/comicvine";
import { igdbImage, igdbQuery } from "./sources/igdb";
import { malGet } from "./sources/mal";
import { tmdbGet, tmdbImage } from "./sources/tmdb";
import { yearOf, type LibraryStatus, type MediaType } from "./types";

export interface Suggestion {
  type: MediaType;
  externalId: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
  /** Comics : l'arc conseillé dans cette série (« La Cour des Hiboux »). */
  note: string | null;
}

/** Nombre d'œuvres affichées, et au plus combien déjà dans ta bibliothèque. */
export const SUGGESTIONS_SHOWN = 5;
export const SUGGESTIONS_FROM_LIBRARY = 2;

const DAY = 86_400_000;

interface TmdbItem {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  original_language?: string;
  genre_ids?: number[];
}

async function fromTmdb(env: CloudflareEnv, type: "movie" | "tv", id: string): Promise<Suggestion[]> {
  const page = (kind: "recommendations" | "similar") => tmdbGet<{ results?: TmdbItem[] }>(env.TMDB_API_TOKEN, `/${type}/${Number(id)}/${kind}`);
  let items = (await page("recommendations")).results ?? [];
  // Peu de visiteurs sur l'œuvre : pas de recommandations, les œuvres « similaires » (genres, mots-clés) à la place.
  if (items.length < SUGGESTIONS_SHOWN) items = [...items, ...((await page("similar").catch(() => null))?.results ?? [])];
  return items
    // Une série d'animation japonaise est un anime dans Omnilog (fiche MyAnimeList) : pas parmi les séries.
    .filter((i) => !(type === "tv" && i.original_language === "ja" && (i.genre_ids ?? []).includes(16)))
    .map((i) => ({
      type,
      externalId: String(i.id),
      title: (type === "movie" ? i.title : i.name) ?? "Sans titre",
      year: yearOf(type === "movie" ? i.release_date : i.first_air_date),
      posterUrl: tmdbImage(i.poster_path, "w342"),
      note: null,
    }));
}

interface MalRecommendations {
  recommendations?: { node: { id: number; title: string; main_picture?: { medium?: string; large?: string } } }[];
}

async function fromMal(env: CloudflareEnv, type: "anime" | "manga", id: string): Promise<Suggestion[]> {
  const data = await malGet<MalRecommendations>(env.MAL_CLIENT_ID, `/${type}/${Number(id)}`, { fields: "recommendations" });
  return (data.recommendations ?? []).map(({ node }) => ({
    type,
    externalId: String(node.id),
    title: node.title,
    year: null,
    posterUrl: node.main_picture?.large ?? node.main_picture?.medium ?? null,
    note: null,
  }));
}

interface IgdbSimilar {
  similar_games?: { id: number; name: string; first_release_date?: number; cover?: { image_id: string } }[];
}

async function fromIgdb(env: CloudflareEnv, id: string): Promise<Suggestion[]> {
  const [game] = await igdbQuery<IgdbSimilar[]>(
    env,
    "games",
    `fields similar_games.name, similar_games.first_release_date, similar_games.cover.image_id; where id = ${Number(id)};`,
  );
  return (game?.similar_games ?? []).map((g) => ({
    type: "game" as const,
    externalId: String(g.id),
    title: g.name,
    year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
    posterUrl: igdbImage(g.cover?.image_id, "t_cover_big"),
    note: null,
  }));
}

const AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** Ce que l'IA doit renvoyer : des séries (nom anglais exact, année de début) et éventuellement un arc. */
const AI_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: { series: { type: "string" }, year: { type: "integer" }, arc: { type: ["string", "null"] } },
        required: ["series"],
      },
    },
  },
  required: ["suggestions"],
};

interface AiPick {
  series: string;
  year: number | null;
  arc: string | null;
}

/** Réponse de l'IA → liste propre (le texte peut arriver déjà analysé ou en chaîne JSON). */
export function parseAiPicks(response: unknown): AiPick[] {
  let value = response;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value.slice(value.indexOf("{"), value.lastIndexOf("}") + 1));
    } catch {
      return [];
    }
  }
  const list = (value as { suggestions?: unknown })?.suggestions;
  if (!Array.isArray(list)) return [];
  return list
    .map((raw): AiPick | null => {
      const r = raw as Record<string, unknown>;
      const series = typeof r.series === "string" ? r.series.trim().slice(0, 100) : "";
      if (!series) return null;
      const year = typeof r.year === "number" && r.year >= 1930 && r.year <= 2100 ? Math.round(r.year) : null;
      const arc = typeof r.arc === "string" && r.arc.trim() ? r.arc.trim().slice(0, 100) : null;
      return { series, year, arc };
    })
    .filter((p): p is AiPick => p !== null)
    .slice(0, 8);
}

/**
 * Série Comic Vine correspondant à une proposition de l'IA : même nom (accents et casse ignorés), l'année la plus
 * proche si l'IA en donne une, sinon la plus longue. null si rien ne correspond (titre inventé ou mal nommé).
 */
export function matchVolume(pick: Pick<AiPick, "series" | "year">, hits: VolumeHit[], exclude: Set<string>): VolumeHit | null {
  const wanted = normalizeSearch(pick.series.replace(/\s*\(\d{4}\)\s*$/, ""));
  const same = hits.filter((h) => normalizeSearch(h.name) === wanted && !exclude.has(String(h.id)));
  if (same.length === 0) return null;
  const distance = (h: VolumeHit) => (pick.year !== null && h.year !== null ? Math.abs(h.year - pick.year) : 50);
  return same.sort((a, b) => distance(a) - distance(b) || (b.issueCount ?? 0) - (a.issueCount ?? 0))[0];
}

async function fromAi(env: CloudflareEnv, id: string): Promise<Suggestion[]> {
  if (!env.AI) return [];
  const [{ volume }, characters] = await Promise.all([getComicVineVolume(env, id), volumeCharacters(env, id).catch(() => [] as string[])]);
  const about = [
    `Série de comics : « ${volume.name} »${volume.start_year ? ` (${volume.start_year})` : ""}${volume.publisher?.name ? `, ${volume.publisher.name}` : ""}.`,
    characters.length > 0 ? `Personnages principaux : ${characters.join(", ")}.` : null,
  ]
    .filter(Boolean)
    .join("\n");
  countApiCall("Workers AI");
  const result = (await (env.AI as unknown as { run: (model: string, input: unknown) => Promise<{ response?: unknown }> }).run(AI_MODEL, {
    messages: [
      {
        role: "system",
        content:
          "Tu conseilles des lecteurs de comics. Tu ne proposes que des séries qui existent vraiment, avec leur nom exact tel qu'il est publié en anglais (sans numéro de volume) et leur année de début. Réponds uniquement en JSON.",
      },
      {
        role: "user",
        content: `${about}\n\nPropose 8 autres séries de comics, parmi les plus populaires et les plus appréciées, liées à ces personnages (mêmes héros, mêmes équipes, mêmes univers). Pour chacune, indique si possible un arc célèbre à lire (son nom en anglais), sinon null. Pas la série donnée elle-même.`,
      },
    ],
    response_format: { type: "json_schema", json_schema: AI_SCHEMA },
    max_tokens: 700,
    temperature: 0.2,
  })) ?? { response: null };
  const picks = parseAiPicks(result.response);
  // Chaque proposition est cherchée sur Comic Vine : seules les séries retrouvées sont gardées.
  const seen = new Set([id]);
  const out: Suggestion[] = [];
  for (const pick of picks) {
    const hits = await searchVolumeHits(env, pick.series).catch(() => [] as VolumeHit[]);
    const hit = matchVolume(pick, hits, seen);
    if (!hit) continue;
    seen.add(String(hit.id));
    out.push({ type: "comic", externalId: String(hit.id), title: hit.name, year: hit.year, posterUrl: hit.posterUrl, note: pick.arc });
  }
  return out;
}

/** Œuvres à suggérer pour cette fiche (sans elle-même ni doublon), dans l'ordre de la source. Vide en cas d'échec. */
export async function getSuggestions(env: CloudflareEnv, type: MediaType, externalId: string): Promise<Suggestion[]> {
  if (!/^\d{1,12}$/.test(externalId)) return [];
  const load = async () => {
    const list =
      type === "movie" || type === "tv"
        ? await fromTmdb(env, type, externalId)
        : type === "anime" || type === "manga"
          ? await fromMal(env, type, externalId)
          : type === "game"
            ? await fromIgdb(env, externalId)
            : await fromAi(env, externalId);
    const seen = new Set([externalId]);
    return list.filter((s) => !seen.has(s.externalId) && seen.add(s.externalId)).slice(0, 20);
  };
  try {
    return await cached(env.DB, `reco:${type}:${externalId}`, (list: Suggestion[]) => (list.length === 0 ? DAY : type === "comic" ? 30 * DAY : 7 * DAY), load);
  } catch (error) {
    console.error("Suggestions en échec", type, externalId, error);
    return [];
  }
}

/** Les 5 œuvres affichées, dans l'ordre de la source : 2 au plus déjà dans ta bibliothèque, les autres pas encore. */
export function pickSuggestions<T extends { status: LibraryStatus | null }>(list: T[]): T[] {
  const out: T[] = [];
  let owned = 0;
  for (const s of list) {
    if (out.length >= SUGGESTIONS_SHOWN) break;
    if (s.status !== null) {
      if (owned >= SUGGESTIONS_FROM_LIBRARY) continue;
      owned++;
    }
    out.push(s);
  }
  return out;
}
