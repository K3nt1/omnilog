// « Tu voulais dire… ? » (v1.1) : aucune source ne corrige les fautes de frappe. Quand une recherche donne peu de
// résultats, on cherche un titre proche (1 ou 2 lettres d'écart) parmi le catalogue Omnilog (œuvres déjà ajoutées
// par quelqu'un) et parmi les résultats d'une recherche élargie (début de chaque mot : « pokmon » → « pok »).
import { normalizeSearch } from "./search-text";
import { MAL_MIN_QUERY_LENGTH, searchMal } from "./sources/mal";
import { searchTmdb } from "./sources/tmdb";
import type { MediaType } from "./types";

/** En dessous de ce nombre de résultats, on cherche une suggestion. */
export const SUGGEST_BELOW = 3;

/** Distance de Damerau-Levenshtein (lettre ajoutée, retirée, changée ou deux lettres inversées). */
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const words = (text: string) => normalizeSearch(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

/**
 * Le titre le plus proche de la saisie, coupé au même nombre de mots (« pokmon » → « Pokémon », pas
 * « Pokémon : Le Film »). Écart toléré : 1 lettre jusqu'à 5 lettres, 2 au-delà. null si rien d'assez proche,
 * ou si la saisie est déjà exacte.
 */
export function closestTitle(query: string, titles: string[]): string | null {
  const q = words(query).join(" ");
  const n = q.split(" ").length;
  if (q.length < 3) return null;
  const max = q.length <= 5 ? 1 : 2;
  let best: { title: string; d: number } | null = null;
  for (const title of titles) {
    const ws = words(title);
    if (ws.length < n) continue;
    const head = ws.slice(0, n).join(" ");
    const d = distance(q, head);
    if (d === 0) return null; // un titre commence exactement comme la saisie : pas de faute à corriger
    if (d <= max && (!best || d < best.d)) best = { title: displayHead(title, n), d };
  }
  return best?.title ?? null;
}

/** Les `n` premiers mots du titre, avec sa casse et ses accents (« Pokémon : Le Film » → « Pokémon »). */
function displayHead(title: string, n: number): string {
  const parts = title.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p));
  return parts.slice(0, n).join(" ").replace(/[\s:,.!?;-]+$/u, "");
}

/** Recherche élargie : les 3 premières lettres de chaque mot (« pokmon » → « pok »). */
export function widenedQuery(query: string): string {
  return words(query)
    .map((w) => w.slice(0, 3))
    .join(" ");
}

/** Suggestion pour une recherche qui a donné peu de résultats (null si rien d'assez proche). */
export async function suggestTitle(env: CloudflareEnv, query: string, types: Set<MediaType>): Promise<string | null> {
  const list = [...types];
  const { results: catalog } = await env.DB.prepare(
    `SELECT title FROM media WHERE type IN (${list.map(() => "?").join(", ")}) ORDER BY id DESC LIMIT 5000`,
  )
    .bind(...list)
    .all<{ title: string }>();
  const fromCatalog = closestTitle(query, catalog.map((r) => r.title));
  if (fromCatalog) return fromCatalog;
  const wide = widenedQuery(query);
  if (wide.length < 3) return null;
  const searches: Promise<string[]>[] = [];
  if (types.has("movie") || types.has("tv")) {
    searches.push(searchTmdb(env.TMDB_API_TOKEN, wide, types).then((r) => r.flatMap((x) => [x.title, ...(x.matchTitles ?? [])])));
  }
  for (const kind of ["anime", "manga"] as const) {
    if (types.has(kind) && wide.length >= MAL_MIN_QUERY_LENGTH) {
      searches.push(searchMal(env.MAL_CLIENT_ID, kind, wide).then((r) => r.flatMap((x) => [x.title, ...(x.matchTitles ?? [])])));
    }
  }
  const found = (await Promise.allSettled(searches)).flatMap((s) => (s.status === "fulfilled" ? s.value : []));
  return closestTitle(query, found);
}
