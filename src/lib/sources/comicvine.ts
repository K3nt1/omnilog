// Comic Vine : comics. Doc : https://comicvine.gamespot.com/api/documentation
// Une série (« volume » chez Comic Vine) = une œuvre ; ses numéros (« issues ») se suivent comme des épisodes.
// Limites : 200 requêtes par heure et par ressource, User-Agent obligatoire, usage non commercial avec lien vers Comic Vine.
import { cached } from "../source-cache";
import { fetchJson, SourceError } from "./http";
import { issueLabel } from "../labels";
import type { ReleaseInfo } from "../release-shared";
import { resultKey, yearOf, type MediaDetails, type SearchResult } from "../types";

const API = "https://comicvine.gamespot.com/api";
const USER_AGENT = "Omnilog/0.8 (+https://omnilog.kantinus.workers.dev)";
/** Une série dont le dernier numéro date de moins de 4 mois (ou annoncé) est considérée en cours de publication. */
const ONGOING_DAYS = 120;
/** Numéros par page dans la liste d'une série (une requête Comic Vine par page). */
export const ISSUES_PER_PAGE = 100;

interface CvImage {
  medium_url?: string;
  small_url?: string;
  super_url?: string;
  screen_large_url?: string;
}

export interface CvVolume {
  id: number;
  name: string;
  start_year?: string | null;
  count_of_issues?: number;
  publisher?: { name: string } | null;
  image?: CvImage | null;
  deck?: string | null;
  description?: string | null;
  site_detail_url?: string;
  first_issue?: { issue_number?: string } | null;
  last_issue?: { id?: number; issue_number?: string } | null;
}

export interface CvIssue {
  id: number;
  issue_number: string;
  name?: string | null;
  cover_date?: string | null;
  store_date?: string | null;
  image?: CvImage | null;
  site_detail_url?: string;
}

interface CvResponse<T> {
  status_code: number;
  error: string;
  number_of_total_results?: number;
  results: T;
}

/** Accès à Comic Vine : la clé d'API, et la base pour garder les réponses (facultative). */
export interface ComicVineAccess {
  COMICVINE_API_KEY?: string;
  DB?: D1Database;
}

const HOUR = 3_600_000;
/**
 * Durée de conservation d'une réponse : Comic Vine limite à 200 requêtes par heure et par ressource.
 * Les derniers numéros (prochaine sortie) restent frais ; le reste change rarement.
 */
function cacheTtl(path: string, params: Record<string, string>): number {
  if (path === "issues/" && params.limit === "6") return 3 * HOUR;
  if (path === "issues/") return 12 * HOUR;
  return 24 * HOUR;
}

const DAY = 24 * HOUR;

/** Appel à l'API (clé, format JSON, User-Agent), réponses gardées dans D1, erreurs de Comic Vine traduites. */
async function cv<T>(
  access: ComicVineAccess,
  path: string,
  params: Record<string, string>,
  ttl?: (response: CvResponse<T>) => number,
): Promise<CvResponse<T>> {
  const key = access.COMICVINE_API_KEY;
  if (!key) throw new SourceError("Comic Vine", "Comic Vine : clé d'API absente (COMICVINE_API_KEY)");
  const cacheKey = `cv:${path}?${Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&")}`;
  return cached(access.DB, cacheKey, ttl ?? cacheTtl(path, params), () => cvFetch<T>(key, path, params));
}

async function cvFetch<T>(key: string, path: string, params: Record<string, string>): Promise<CvResponse<T>> {
  const url = new URL(`${API}/${path}`);
  url.searchParams.set("api_key", key);
  url.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  let data: CvResponse<T>;
  try {
    data = await fetchJson<CvResponse<T>>("Comic Vine", url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  } catch (error) {
    // Comic Vine répond 420 / 429 quand on dépasse la limite horaire.
    if (error instanceof SourceError && (error.status === 420 || error.status === 429)) {
      throw new SourceError("Comic Vine", "Comic Vine : limite de requêtes atteinte, réessaie dans un moment", error.status);
    }
    throw error;
  }
  if (data.status_code === 100) throw new SourceError("Comic Vine", "Comic Vine : clé d'API refusée", 401);
  if (data.status_code === 101) throw new SourceError("Comic Vine", "Comic Vine : série introuvable", 404);
  if (data.status_code === 107) throw new SourceError("Comic Vine", "Comic Vine : limite de requêtes atteinte, réessaie dans un moment", 429);
  if (data.status_code !== 1) throw new SourceError("Comic Vine", `Comic Vine : ${data.error || "erreur"}`);
  // Seul ce qui sert est gardé (moins de place dans le cache).
  return { status_code: data.status_code, error: data.error, number_of_total_results: data.number_of_total_results, results: data.results };
}

/** Texte brut à partir du HTML de Comic Vine (descriptions). */
export function stripHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  const text = html
    .replace(/<(script|style|table|figure)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h\d|li|div)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n\n")
    .trim();
  return text || null;
}

/** Résumé court (« deck ») sinon début de la description, sans HTML. */
export function overviewOf(volume: CvVolume): string | null {
  const deck = stripHtml(volume.deck);
  if (deck) return deck;
  const text = stripHtml(volume.description);
  if (!text) return null;
  return text.length > 1500 ? `${text.slice(0, 1500).replace(/\s+\S*$/, "")}…` : text;
}

/** « 42 » → 42, « 1.5 » → 1.5 ; null pour « Annual 1 », « ½ »… */
export function issueNumber(value: string | null | undefined): number | null {
  if (!value) return null;
  const n = Number(value.trim());
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const posterOf = (image: CvImage | null | undefined) => image?.medium_url ?? image?.small_url ?? null;

const publisherLine = (volume: CvVolume) =>
  [volume.publisher?.name, volume.count_of_issues ? `${volume.count_of_issues} n°` : null].filter(Boolean).join(" · ") || null;

/** Recherche plus courte : pas envoyée à Comic Vine (trop de résultats, et ça ménage la limite horaire). */
export const COMICVINE_MIN_QUERY_LENGTH = 3;

// Recherches récentes gardées en mémoire tant que le Worker reste actif : la page de recherche relance souvent
// la même requête (retour sur la page, changement de filtre), et Comic Vine limite à 200 requêtes par heure.
const searchCache = new Map<string, { at: number; results: SearchResult[]; more: boolean }>();
const SEARCH_CACHE_MS = 10 * 60_000;

/** Séries par page de recherche. */
const CV_PAGE_SIZE = 20;

export async function searchComicVine(access: ComicVineAccess, query: string, page = 1): Promise<{ results: SearchResult[]; more: boolean }> {
  const cacheKey = `${query.toLowerCase()}|${page}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return { results: cached.results.map((r) => ({ ...r })), more: cached.more };
  const { results, more } = await searchVolumes(access, query, page);
  searchCache.set(cacheKey, { at: Date.now(), results, more });
  if (searchCache.size > 50) searchCache.delete(searchCache.keys().next().value!);
  return { results: results.map((r) => ({ ...r })), more };
}

async function searchVolumes(access: ComicVineAccess, query: string, page: number): Promise<{ results: SearchResult[]; more: boolean }> {
  const data = await cv<CvVolume[]>(access, "search/", {
    resources: "volume",
    query,
    limit: String(CV_PAGE_SIZE),
    page: String(page),
    field_list: "id,name,start_year,publisher,image,count_of_issues",
  });
  const results = data.results.map((volume): SearchResult => {
    const externalId = String(volume.id);
    return {
      key: resultKey("comic", "comicvine", externalId),
      type: "comic",
      source: "comicvine",
      externalId,
      title: volume.name,
      // Beaucoup de séries portent le même nom (« Batman ») : l'éditeur et le nombre de numéros les distinguent.
      originalTitle: publisherLine(volume),
      year: yearOf(volume.start_year),
      posterUrl: posterOf(volume.image),
      libraryStatus: null,
      genres: [],
    };
  });
  return { results, more: data.results.length === CV_PAGE_SIZE };
}

/** Numéros les plus récents d'une série (date de couverture décroissante) : dernier paru et prochains annoncés. */
export async function recentIssues(access: ComicVineAccess, id: string): Promise<CvIssue[]> {
  if (!/^\d{1,12}$/.test(id)) throw new SourceError("Comic Vine", "Comic Vine : série introuvable", 404);
  const data = await cv<CvIssue[]>(access, "issues/", {
    filter: `volume:${id}`,
    sort: "cover_date:desc",
    limit: "6",
    field_list: "id,issue_number,cover_date,store_date",
  });
  return data.results;
}

/** Fiche de la série et ses numéros les plus récents (pour savoir si elle est encore publiée). */
export async function getComicVineVolume(access: ComicVineAccess, id: string): Promise<{ volume: CvVolume; recent: CvIssue[] }> {
  if (!/^\d{1,12}$/.test(id)) throw new SourceError("Comic Vine", "Comic Vine : série introuvable", 404);
  const [volume, recent] = await Promise.all([
    cv<CvVolume>(access, `volume/4050-${id}/`, {
      field_list: "id,name,start_year,publisher,image,count_of_issues,deck,description,site_detail_url,first_issue,last_issue",
    }).then((d) => d.results),
    // Facultatif : sans eux, la série est simplement considérée comme terminée.
    recentIssues(access, id).catch(() => [] as CvIssue[]),
  ]);
  // Une série inexistante renvoie parfois un tableau vide au lieu d'une erreur.
  if (!volume || Array.isArray(volume) || !volume.id) throw new SourceError("Comic Vine", "Comic Vine : série introuvable", 404);
  return { volume, recent };
}

/** Date de sortie d'un numéro : en librairie si connue, sinon date de couverture. */
export const issueDate = (issue: Pick<CvIssue, "store_date" | "cover_date">) => issue.store_date || issue.cover_date || null;

/** En cours de publication : un numéro paru il y a moins de 4 mois, ou annoncé. */
export function isOngoing(recent: CvIssue[], now = Date.now()): boolean {
  return recent.some((issue) => {
    const date = issueDate(issue);
    if (!date) return false;
    const time = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
    return Number.isFinite(time) && time >= now - ONGOING_DAYS * 86_400_000;
  });
}

/** Dernier numéro (le plus grand) : celui qui termine la série une fois lu. */
export function lastIssueNumber(volume: Pick<CvVolume, "last_issue" | "count_of_issues"> | null, recent: CvIssue[]): number | null {
  const candidates = [issueNumber(volume?.last_issue?.issue_number), ...recent.map((i) => issueNumber(i.issue_number))].filter(
    (n): n is number => n !== null,
  );
  if (candidates.length > 0) return Math.max(...candidates);
  return volume?.count_of_issues || null;
}

/**
 * Sortie à afficher : le prochain numéro annoncé (date en librairie à venir), sinon le dernier paru.
 * `lastLabel` garde le dernier numéro paru dans les deux cas : quand il change, c'est une nouveauté.
 * La date en librairie est préférée à la date de couverture, souvent fixée deux mois plus tard.
 */
export function comicRelease(recent: CvIssue[], now = new Date()): ReleaseInfo | null {
  const today = now.toISOString().slice(0, 10);
  const dated = recent
    .map((issue) => ({ number: issueNumber(issue.issue_number), date: issueDate(issue)?.slice(0, 10) ?? null, approx: !issue.store_date }))
    .filter((i): i is { number: number; date: string; approx: boolean } => i.number !== null && i.date !== null);
  const upcoming = dated.filter((i) => i.date > today).sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
  const released = dated.filter((i) => i.date <= today).sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
  const last = released[0];
  const next = upcoming[0];
  const lastLabel = last ? issueLabel(last.number) : "";
  // Sans date de mise en vente, la date de couverture ne donne que le mois.
  if (next) return { kind: "next", label: issueLabel(next.number), at: next.date, precision: "day", lastLabel, ...(next.approx ? { approx: true } : {}) };
  if (last) return { kind: "last", label: lastLabel, at: last.date, precision: "day", lastLabel };
  return null;
}

/** Publication d'une série (une requête) : en cours ?, dernier numéro, prochaine sortie. Pour la tâche programmée. */
export async function comicPublication(
  access: ComicVineAccess,
  id: string,
): Promise<{ isOngoing: boolean; nextRelease: ReleaseInfo | null; totalChapters: number | null }> {
  const recent = await recentIssues(access, id);
  return { isOngoing: isOngoing(recent), nextRelease: comicRelease(recent), totalChapters: lastIssueNumber(null, recent) };
}

export async function getComicVineDetails(access: ComicVineAccess, id: string): Promise<MediaDetails> {
  const { volume, recent } = await getComicVineVolume(access, id);
  const startYear = yearOf(volume.start_year);
  return {
    type: "comic",
    source: "comicvine",
    externalId: String(volume.id),
    title: volume.name,
    originalTitle: null,
    overview: overviewOf(volume),
    posterUrl: posterOf(volume.image),
    backdropUrl: null,
    releaseDate: startYear ? `${startYear}-01-01` : null,
    runtimeMinutes: null,
    totalEpisodes: null,
    totalChapters: lastIssueNumber(volume, recent),
    totalVolumes: null,
    isOngoing: isOngoing(recent),
    seasons: [],
    extra: {
      publisher: volume.publisher?.name ?? null,
      issueCount: volume.count_of_issues ?? null,
      url: volume.site_detail_url ?? null,
    },
  };
}

const ISSUE_FIELDS = "id,issue_number,name,cover_date,store_date,image,site_detail_url";

/** Par numéro (« Annual 1 » et autres numéros non numériques à la fin), puis par date. */
function byIssueNumber(a: CvIssue, b: CvIssue): number {
  const na = issueNumber(a.issue_number);
  const nb = issueNumber(b.issue_number);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  if (na === null && nb !== null) return 1;
  if (na !== null && nb === null) return -1;
  return (issueDate(a) ?? "").localeCompare(issueDate(b) ?? "");
}

export interface IssuePage {
  issues: CvIssue[];
  /** Page renvoyée (à partir de 0). */
  page: number;
  /** Nombre de pages de la série. */
  pages: number;
  /** Nombre de numéros de la série. */
  total: number;
}

/**
 * Une page de numéros d'une série (une requête), dans l'ordre de parution.
 * `page` : numéro de page, ou `{ around: n }` pour la page qui contient sans doute le n° n.
 * Une page pleine qui n'est pas la dernière reste en cache 7 jours (ces numéros ne bougent plus) ;
 * la dernière, où arrivent les nouveaux numéros, 12 heures.
 */
export async function getComicVineIssuePage(access: ComicVineAccess, id: string, page: number | { around: number }): Promise<IssuePage> {
  if (!/^\d{1,12}$/.test(id)) throw new SourceError("Comic Vine", "Comic Vine : série introuvable", 404);
  const fetchPage = (p: number) =>
    cv<CvIssue[]>(
      access,
      "issues/",
      { filter: `volume:${id}`, sort: "cover_date:asc", limit: String(ISSUES_PER_PAGE), offset: String(p * ISSUES_PER_PAGE), field_list: ISSUE_FIELDS },
      (r) => (r.results.length === ISSUES_PER_PAGE && (p + 1) * ISSUES_PER_PAGE < (r.number_of_total_results ?? 0) ? 7 * DAY : 12 * HOUR),
    );
  // Les numéros suivent à peu près l'ordre de parution : le n° 742 est vers la 8e page.
  let p = typeof page === "number" ? page : Math.floor(Math.max(page.around - 1, 0) / ISSUES_PER_PAGE);
  p = Math.max(0, Math.min(p, 1000));
  let data = await fetchPage(p);
  let total = data.number_of_total_results ?? data.results.length;
  const pages = Math.max(1, Math.ceil(total / ISSUES_PER_PAGE));
  // Page au-delà de la fin (moins de numéros que prévu) : la dernière à la place.
  if (p >= pages && total > 0) {
    p = pages - 1;
    data = await fetchPage(p);
    total = data.number_of_total_results ?? total;
  }
  return { issues: [...data.results].sort(byIssueNumber), page: p, pages, total };
}

/** Un numéro précis d'une série (« 742 », « Annual 1 ») : une seule requête, sans charger la liste. */
export async function findComicVineIssue(access: ComicVineAccess, id: string, label: string): Promise<CvIssue[]> {
  if (!/^\d{1,12}$/.test(id)) throw new SourceError("Comic Vine", "Comic Vine : série introuvable", 404);
  const data = await cv<CvIssue[]>(
    access,
    "issues/",
    // Les filtres Comic Vine sont séparés par des virgules et des deux-points : la saisie est vérifiée avant.
    { filter: `volume:${id},issue_number:${label}`, limit: "20", field_list: ISSUE_FIELDS },
    (r) => (r.results.length > 0 ? 7 * DAY : 12 * HOUR),
  );
  // Par sécurité, seuls les numéros qui correspondent vraiment à la saisie sont gardés (« 7 » ≠ « 70 »).
  const wanted = label.trim().toLowerCase();
  const n = issueNumber(label);
  return data.results
    .filter((i) => i.issue_number?.trim().toLowerCase() === wanted || (n !== null && issueNumber(i.issue_number) === n))
    .sort(byIssueNumber);
}

/** Détail d'un numéro (page d'un numéro) : résumé, auteurs, personnages. Gardé 7 jours. */
export interface CvIssueDetail extends CvIssue {
  deck?: string | null;
  description?: string | null;
  volume?: { id: number; name: string } | null;
  person_credits?: { name: string; role?: string | null }[] | null;
  character_credits?: { name: string }[] | null;
}

export async function getComicVineIssue(access: ComicVineAccess, issueId: number): Promise<CvIssueDetail | null> {
  if (!Number.isInteger(issueId) || issueId <= 0) return null;
  const data = await cv<CvIssueDetail>(
    access,
    `issue/4000-${issueId}/`,
    { field_list: `${ISSUE_FIELDS},deck,description,volume,person_credits,character_credits` },
    () => 7 * DAY,
  );
  return data.results && !Array.isArray(data.results) && data.results.id ? data.results : null;
}

/** Couvertures des premiers numéros, pour choisir l'affiche d'une série. */
export async function comicCovers(access: ComicVineAccess, id: string): Promise<string[]> {
  if (!/^\d{1,12}$/.test(id)) return [];
  const data = await cv<CvIssue[]>(access, "issues/", {
    filter: `volume:${id}`,
    sort: "cover_date:asc",
    limit: "30",
    field_list: "id,image",
  });
  return [...new Set(data.results.map((i) => posterOf(i.image)).filter((u): u is string => !!u))];
}

/** Personnages les plus présents d'une série (« Tu pourrais aussi aimer » des comics). Gardé 30 jours. */
export async function volumeCharacters(access: ComicVineAccess, id: string, limit = 6): Promise<string[]> {
  if (!/^\d{1,12}$/.test(id)) return [];
  const data = await cv<{ characters?: { name: string; count?: string | number }[] }>(
    access,
    `volume/4050-${id}/`,
    { field_list: "characters" },
    () => 30 * DAY,
  );
  return [...(data.results?.characters ?? [])]
    .sort((a, b) => Number(b.count ?? 0) - Number(a.count ?? 0))
    .slice(0, limit)
    .map((c) => c.name);
}

/** Série Comic Vine telle que vue pendant un import (sans fiche complète). */
export interface VolumeHit {
  id: number;
  name: string;
  year: number | null;
  publisher: string | null;
  issueCount: number | null;
  posterUrl: string | null;
}

const toHit = (v: CvVolume): VolumeHit => ({
  id: v.id,
  name: v.name,
  year: yearOf(v.start_year),
  publisher: v.publisher?.name ?? null,
  issueCount: v.count_of_issues ?? null,
  posterUrl: posterOf(v.image),
});

/** Séries dont le nom correspond (recherche plein texte, 20 premiers résultats). */
export async function searchVolumeHits(access: ComicVineAccess, name: string): Promise<VolumeHit[]> {
  const data = await cv<CvVolume[]>(access, "search/", {
    resources: "volume",
    query: name,
    limit: "20",
    field_list: "id,name,start_year,publisher,image,count_of_issues",
  });
  return data.results.map(toHit);
}

/**
 * Séries dont le nom contient `name` (filtre de la liste des séries, 100 au plus).
 * Complète la recherche plein texte pour les noms très courants (« Batman » : des dizaines de séries).
 */
export async function filterVolumeHits(access: ComicVineAccess, name: string): Promise<VolumeHit[]> {
  const data = await cv<CvVolume[]>(access, "volumes/", {
    filter: `name:${name.replace(/[,|]/g, " ")}`,
    limit: "100",
    field_list: "id,name,start_year,publisher,image,count_of_issues",
  });
  return data.results.map(toHit);
}
