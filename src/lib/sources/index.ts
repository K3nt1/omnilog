// Point d'entrée unique : recherche dans toutes les sources en parallèle,
// et récupération de la fiche complète d'une œuvre.
import { normalizeSearch } from "../search-text";
import { COMICVINE_MIN_QUERY_LENGTH, getComicVineDetails, searchComicVine } from "./comicvine";
import { SourceError } from "./http";
import { gameSlugFromLink, getIgdbDetails, searchIgdb, searchIgdbLink } from "./igdb";
import { getMalDetails, MAL_MIN_QUERY_LENGTH, searchMalPage } from "./mal";
import { getTmdbDetails, searchTmdbCollections, searchTmdbType, type SearchPage } from "./tmdb";
import type { MediaDetails, MediaSource, MediaType, SearchResponse, SearchResult } from "../types";

/** Lettres accentuées (« pokémon ») : certaines sources (MyAnimeList, IGDB) n'en tiennent pas compte de la même façon. */
const hasAccents = (text: string) => /[\u0300-\u036f]/.test(text.normalize("NFD"));
const withoutAccents = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");

/**
 * Recherche dans les sources des types demandés, en parallèle. `page` : page suivante (« Voir plus »), la même pour
 * chaque source interrogée ; `more` dit, par type, s'il en reste. Page 1 seulement : collections de films TMDB.
 */
export async function searchAll(env: CloudflareEnv, query: string, types: Set<MediaType>, adult = false, page = 1): Promise<SearchResponse> {
  const tasks: { source: MediaSource; type: MediaType | null; run: (q: string) => Promise<SearchPage> }[] = [];

  // Lien de jeu Backloggd / IGDB collé : ce jeu-là seulement (les autres sources n'ont rien à y chercher).
  const slug = gameSlugFromLink(query);
  if (slug) {
    tasks.push({ source: "igdb", type: null, run: async () => ({ results: await searchIgdbLink(env, slug), more: false }) });
  }
  const wanted: Set<MediaType> = slug ? new Set() : types;

  // Films et séries : une recherche TMDB dédiée à chacun (20 résultats chacune, sans les personnes).
  if (wanted.has("movie")) tasks.push({ source: "tmdb", type: "movie", run: (q) => searchTmdbType(env.TMDB_API_TOKEN, q, "movie", page) });
  if (wanted.has("tv")) tasks.push({ source: "tmdb", type: "tv", run: (q) => searchTmdbType(env.TMDB_API_TOKEN, q, "tv", page) });
  if (wanted.has("game")) {
    tasks.push({ source: "igdb", type: "game", run: (q) => searchIgdb(env, q, page) });
  }
  if (wanted.has("comic") && query.length >= COMICVINE_MIN_QUERY_LENGTH) {
    tasks.push({ source: "comicvine", type: "comic", run: (q) => searchComicVine(env, q, page) });
  }
  if (query.length >= MAL_MIN_QUERY_LENGTH) {
    if (wanted.has("anime")) tasks.push({ source: "mal", type: "anime", run: (q) => searchMalPage(env.MAL_CLIENT_ID, "anime", q, adult, page) });
    if (wanted.has("manga")) tasks.push({ source: "mal", type: "manga", run: (q) => searchMalPage(env.MAL_CLIENT_ID, "manga", q, adult, page) });
  }

  // Rien avec les accents (« pokémon ») : on réessaie sans (« pokemon »).
  const runWithVariant = async (task: (typeof tasks)[number]): Promise<SearchPage> => {
    const first = await task.run(query);
    if (first.results.length > 0 || !hasAccents(query)) return first;
    return task.run(withoutAccents(query));
  };

  // allSettled : si une source tombe en panne, les autres résultats s'affichent quand même.
  const [settled, collections] = await Promise.all([
    Promise.allSettled(tasks.map(runWithVariant)),
    page === 1 && wanted.has("movie") ? searchTmdbCollections(env.TMDB_API_TOKEN, query).catch(() => []) : Promise.resolve([]),
  ]);

  const results: SearchResult[] = [];
  const errors: SearchResponse["errors"] = [];
  const more: Partial<Record<MediaType, boolean>> = {};
  settled.forEach((outcome, index) => {
    if (outcome.status === "fulfilled") {
      results.push(...outcome.value.results);
      const type = tasks[index].type;
      if (type) more[type] = outcome.value.more;
    } else {
      const reason = outcome.reason;
      console.error(`Recherche ${tasks[index].source} en échec`, reason);
      errors.push({
        source: tasks[index].source,
        message: reason instanceof SourceError ? reason.message : `${tasks[index].source} : erreur inattendue`,
      });
    }
  });

  const cleaned = dropAnimeDuplicates(results).map((r) => {
    const copy = { ...r };
    delete copy.matchTitles;
    delete copy.animeLike;
    return copy;
  });
  return { results: cleaned, errors, more, collections: collections.slice(0, 3) };
}

/**
 * Un anime japonais existe souvent deux fois : chez TMDB (série / film d'animation) et chez MyAnimeList.
 * On garde la version MAL, qui sert pour les animes dans Omnilog, et on retire la version TMDB quand
 * c'est bien la même œuvre : animation en japonais, même titre (français, original, anglais ou japonais)
 * et année à un an près. Sinon (pas d'équivalent MAL dans les résultats), le résultat TMDB reste.
 */
export function dropAnimeDuplicates(results: SearchResult[]): SearchResult[] {
  const animes = results.filter((r) => r.type === "anime");
  if (animes.length === 0) return results;
  // Titres comparés sans accents ni ponctuation ; les titres japonais restent comparables.
  const key = (t: string) => normalizeSearch(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const titlesOf = (r: SearchResult) => new Set((r.matchTitles ?? [r.title]).map(key).filter(Boolean));
  const malTitles = animes.map((a) => ({ year: a.year, titles: titlesOf(a) }));
  return results.filter((r) => {
    if (r.source !== "tmdb" || !r.animeLike) return true;
    const titles = titlesOf(r);
    return !malTitles.some(
      (a) =>
        [...titles].some((t) => a.titles.has(t)) &&
        (r.year === null || a.year === null || Math.abs(r.year - a.year) <= 1),
    );
  });
}

export function getDetails(
  env: CloudflareEnv,
  type: MediaType,
  externalId: string,
): Promise<MediaDetails> {
  switch (type) {
    case "movie":
    case "tv":
      return getTmdbDetails(env.TMDB_API_TOKEN, type, externalId);
    case "game":
      return getIgdbDetails(env, externalId);
    case "anime":
    case "manga":
      return getMalDetails(env.MAL_CLIENT_ID, type, externalId);
    case "comic":
      return getComicVineDetails(env, externalId);
  }
}
