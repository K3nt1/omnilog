// Format des données échangées entre la page d'import (navigateur) et /api/import.
import type { LibraryStatus } from "../types";

/** Taille des paquets envoyés au serveur (limites des Workers gratuits : 50 appels sortants et 50 requêtes D1). */
export const IMPORT_BATCH_SIZE = { mal: 8, letterboxd: 5, justwatch: 5, locg: 5, backloggd: 40 } as const;

// ---------- MyAnimeList ----------

export interface MalImportItem {
  key: string; // "mal:anime:52991"
  kind: "anime" | "manga";
  malId: string;
  title: string;
  status: LibraryStatus;
  score: number | null; // 1 à 10
  progress: number; // épisodes vus / chapitres lus
  /** Manga : tomes lus (absent des anciennes versions de la page d'import). */
  volumes?: number;
  total: number | null; // total connu dans l'export
  startDate: string | null; // AAAA-MM-JJ
  finishDate: string | null;
}

// ---------- Letterboxd ----------

/** Une entrée du journal Letterboxd (un visionnage daté). */
export interface LetterboxdWatch {
  ref: string; // lien boxd.it de l'entrée, ou identifiant construit pour les orphelins
  watchedDate: string | null; // AAAA-MM-JJ
  rating: number | null; // 0,5 à 5 étoiles
  rewatch: boolean;
  tags: string[];
  review: string | null; // HTML d'origine conservé
}

export interface LetterboxdFilm {
  key: string; // "lb:https://boxd.it/2aIU"
  uri: string | null; // lien boxd.it du film (null pour les entrées orphelines)
  name: string;
  year: number | null;
  status: "completed" | "planned";
  rating: number | null; // 0,5 à 5 étoiles
  liked: boolean;
  addedDate: string | null; // date d'ajout sur Letterboxd
  watches: LetterboxdWatch[];
  /** Choix manuel fait dans l'écran de validation. */
  forceTmdbId?: string;
  /** Type de la fiche choisie : une entrée Letterboxd peut correspondre à une série chez TMDB. */
  forceType?: "movie" | "tv";
  /** Accepter que ce film rejoigne une fiche déjà associée à une autre entrée Letterboxd. */
  allowMerge?: boolean;
  /** JustWatch : film ou série, d'après la carte (une série n'a pas de bouton « Vu »). */
  typeHint?: "movie" | "tv";
  /** Écran de validation : c'est cet anime MyAnimeList (v1.1). */
  forceMalId?: string;
  /** Écran de validation : ça ressemble à un anime, mais on garde la fiche TMDB (série ou film). */
  keepTmdb?: boolean;
}

/** Clé d'une entrée Letterboxd dans import_links : lien du film, ou clé construite pour les orphelins. */
export const letterboxdLinkKey = (film: Pick<LetterboxdFilm, "uri" | "key">) => film.uri ?? film.key;

// ---------- JustWatch ----------

/** Un titre relevé par le script JustWatch (fichier justwatch-<date>.json). */
export interface JustWatchTitle {
  title: string;
  year: number | null;
  kind: "movie" | "show";
  watchlist: boolean;
  seen: boolean;
  liked: boolean;
}

// ---------- League of Comic Geeks ----------

/** Un numéro de l'export LoCG (les variantes d'un même numéro sont fusionnées). */
export interface LocgIssue {
  number: number;
  read: boolean;
  rating: number | null; // 0,5 à 5 étoiles
}

/** Une série LoCG : une œuvre « comic » chez Omnilog (une série Comic Vine). */
export interface LocgSeries {
  key: string; // "locg:DC Comics|Absolute Batman (2024 - Present)" ou "…|Absolute Batman 2025 Annual" pour un annual
  name: string; // nom cherché chez Comic Vine (« Absolute Batman », « Batman Annual »)
  label: string; // nom affiché (nom LoCG complet)
  publisher: string | null;
  startYear: number | null;
  issues: LocgIssue[];
  /** Choix manuel fait dans l'écran de validation (identifiant de série Comic Vine). */
  forceComicId?: string;
}

/** Série Comic Vine proposée dans l'écran de validation. */
export interface ComicCandidate {
  comicId: string;
  title: string;
  year: number | null;
  publisher: string | null;
  issueCount: number | null;
  posterUrl: string | null;
}

// ---------- Backloggd ----------

/** Une session de jeu du journal Backloggd (un jour joué). */
export interface BackloggdSession {
  date: string; // AAAA-MM-JJ
  minutes: number | null;
}

/** Un jeu de l'export Backloggd (script de la page d'import), déjà converti en statut Omnilog. */
export interface BackloggdGame {
  key: string; // "bkl:over-the-hill"
  slug: string; // slug IGDB (Backloggd reprend ceux d'IGDB)
  /** Identifiant Backloggd, essayé chez IGDB si le slug ne répond plus (vérifié par le titre). */
  gameId: number | null;
  title: string;
  status: LibraryStatus;
  rating: number | null; // 1 à 10 (demi-étoiles)
  mastered: boolean;
  /** Aussi dans la wishlist Backloggd, avec un autre statut (joué, backlog…). Absent des anciens envois. */
  wishlisted?: boolean;
  sessions: BackloggdSession[];
  /** Jaquette affichée par Backloggd (https), pour un jeu qu'IGDB ne fournit plus. Absente des anciens exports. */
  cover?: string | null;
}

/** Jeu IGDB proposé pour un jeu Backloggd introuvable (« C'est celui-ci »). */
export interface GameCandidate {
  externalId: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
}

export type ImportRequest =
  | { source: "mal"; items: MalImportItem[] }
  | { source: "letterboxd"; items: LetterboxdFilm[] }
  | { source: "justwatch"; items: LetterboxdFilm[] }
  | { source: "locg"; items: LocgSeries[] }
  | { source: "backloggd"; items: BackloggdGame[] };

// ---------- Réponse ----------

export interface MatchCandidate {
  /** Identifiant TMDB, ou MyAnimeList quand mediaType = "anime". */
  tmdbId: string;
  mediaType: "movie" | "tv" | "anime";
  title: string;
  originalTitle: string | null;
  year: number | null;
  posterUrl: string | null;
}

export type ImportItemStatus = "imported" | "updated" | "ambiguous" | "not_found" | "conflict" | "error";

export interface ImportItemResult {
  key: string;
  label: string;
  status: ImportItemStatus;
  message?: string;
  candidates?: MatchCandidate[];
  /** Backloggd : jeu absent d'IGDB, ajouté à la main (fiche `ficheId`), et jeux IGDB proches pour le remplacer. */
  manual?: boolean;
  entryId?: number;
  ficheId?: string;
  gameCandidates?: GameCandidate[];
  /** Fiche TMDB retenue (ou en conflit). */
  tmdbId?: string;
  tmdbType?: "movie" | "tv";
  /** Ça ressemble à un anime absent de la correspondance MAL ↔ TMDB : candidats MAL à choisir, ou garder la fiche TMDB. */
  animeCheck?: boolean;
  /** Rangé dans Animes : nombre d'entrées MAL créées ou complétées. */
  animeEntries?: number;
  /** Conflit : clé de l'autre entrée Letterboxd déjà associée à cette fiche. */
  conflictWith?: string;
  /** League of Comic Geeks : séries Comic Vine proposées, et série retenue. */
  comicCandidates?: ComicCandidate[];
  comicId?: string;
}

export interface ImportCheckResponse {
  missing: string[]; // clés import_links absentes de la base
}

/** Nombre maximum de clés vérifiées par appel à /api/import/check. */
export const IMPORT_CHECK_CHUNK = 450;

export interface ImportResponse {
  results: ImportItemResult[];
}

/**
 * Entrées complétées par appel (dates d'ajout, épisodes) : jusqu'à 2 requêtes D1 chacune, plus une,
 * sous la limite de 50 requêtes par appel du plan gratuit.
 */
export const IMPORT_BACKFILL_CHUNK = 24;
