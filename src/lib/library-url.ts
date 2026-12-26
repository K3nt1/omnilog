// Filtres de la bibliothèque <-> adresse de la page (?statut=…&tri=…), pour pouvoir mettre une vue en favori.
// Utilisable côté serveur comme côté navigateur (aucun accès à la base).
import { isOwnedKey } from "./ownership-shared";
import {
  BUILTIN_SORT,
  directionFor,
  RATING_FILTERS,
  SORT_KEYS,
  sortsFor,
  type DefaultSorts,
  type LibraryQuery,
  type RatingFilter,
  type SortKey,
} from "./browse-shared";
import { STATUS_SLUGS, statusFromSlug, TYPE_SLUGS, typeFromSlug } from "./labels";
import type { MediaType } from "./types";

export type RawSearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Lit les filtres depuis l'adresse. `fixedType` = type imposé par la page (/films/liste).
 * `defaults` = tris par défaut des réglages : celui du type affiché (ou « all ») s'applique sans « tri » dans l'adresse.
 */
/** « Possédé sur » venu de l'adresse : seulement une valeur connue. */
const ownedParam = (value: string | undefined): string | null => (value && value.length <= 70 && isOwnedKey(value) ? value : null);

export function parseLibraryQuery(params: RawSearchParams, fixedType: MediaType | null = null, defaults: DefaultSorts = {}): LibraryQuery {
  const type = fixedType ?? typeFromSlug(first(params.type));
  const sortParam = first(params.tri);
  const allowed = sortsFor(type);
  const chosen = defaults[type ?? "all"];
  const defaultSort = chosen && allowed.includes(chosen.sort) ? chosen : BUILTIN_SORT;
  const sort: SortKey = (SORT_KEYS as readonly string[]).includes(sortParam ?? "") && allowed.includes(sortParam as SortKey)
    ? (sortParam as SortKey)
    : defaultSort.sort;
  const order = first(params.ordre);
  const rating = first(params.note);
  const page = Number.parseInt(first(params.page) ?? "1", 10);
  const yearParam = (name: string) => {
    const n = Number.parseInt(first(params[name]) ?? "", 10);
    return Number.isInteger(n) && n >= 1870 && n <= 2100 ? n : null;
  };
  const year = yearParam("annee");
  const decadeParam = yearParam("decennie");
  // Une année choisie impose sa décennie.
  const decade = year !== null ? Math.floor(year / 10) * 10 : decadeParam !== null ? Math.floor(decadeParam / 10) * 10 : null;
  return {
    type,
    status: statusFromSlug(first(params.statut)),
    favorite: first(params.favoris) === "1",
    rating: (RATING_FILTERS as readonly string[]).includes(rating ?? "") ? (rating as RatingFilter) : null,
    genre: first(params.genre)?.slice(0, 60) || null,
    decade,
    year,
    watchYear: yearParam("visionnage"),
    ongoing: first(params.diffusion) === "1",
    withReview: first(params.critique) === "1",
    tag: first(params.tag)?.slice(0, 60) || null,
    platform: type === "game" ? first(params.plateforme)?.slice(0, 40) || null : null,
    owned: type === "game" ? ownedParam(first(params.possede)) : null,
    playedOn: type === "game" ? first(params.joue)?.trim().slice(0, 60) || null : null,
    search: (first(params.q) ?? "").slice(0, 100),
    sort,
    direction: order === "asc" || order === "desc" ? order : directionFor(sort, defaultSort),
    defaultSort,
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/**
 * Adresse correspondant à des filtres. Les valeurs par défaut ne sont pas écrites,
 * et tout changement de filtre ramène à la page 1 (sauf si `page` est donné).
 */
export function libraryHref(basePath: string, q: LibraryQuery, change: Partial<LibraryQuery> = {}, fixedType = false): string {
  const next: LibraryQuery = { ...q, page: 1, ...change };
  const fallback = next.defaultSort ?? BUILTIN_SORT;
  if (change.sort && !change.direction) next.direction = directionFor(change.sort, fallback);
  const params = new URLSearchParams();
  if (next.type && !fixedType) params.set("type", TYPE_SLUGS[next.type]);
  if (next.status) params.set("statut", STATUS_SLUGS[next.status]);
  if (next.favorite) params.set("favoris", "1");
  if (next.rating) params.set("note", next.rating);
  if (next.genre) params.set("genre", next.genre);
  if (next.year) params.set("annee", String(next.year));
  else if (next.decade) params.set("decennie", String(next.decade));
  if (next.watchYear) params.set("visionnage", String(next.watchYear));
  if (next.ongoing) params.set("diffusion", "1");
  if (next.withReview) params.set("critique", "1");
  if (next.tag) params.set("tag", next.tag);
  if (next.platform && next.type === "game") params.set("plateforme", next.platform);
  if (next.owned && next.type === "game") params.set("possede", next.owned);
  if (next.playedOn && next.type === "game") params.set("joue", next.playedOn);
  if (next.search.trim()) params.set("q", next.search.trim());
  if (next.sort !== fallback.sort) params.set("tri", next.sort);
  if (next.direction !== directionFor(next.sort, fallback)) params.set("ordre", next.direction);
  if (next.page > 1) params.set("page", String(next.page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/** Au moins un filtre actif (hors type imposé par la page, tri et page). */
export function hasFilters(q: LibraryQuery, fixedType = false): boolean {
  return Boolean(
    q.status ||
      q.favorite ||
      q.rating ||
      q.genre ||
      q.decade ||
      q.watchYear ||
      q.ongoing ||
      q.withReview ||
      q.tag ||
      q.platform ||
      q.owned ||
      q.playedOn ||
      q.search.trim() ||
      (!fixedType && q.type),
  );
}
