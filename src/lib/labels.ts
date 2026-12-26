// Libellés et adresses partagés par toutes les pages (bibliothèque, pages par type, recherche).
import { LIBRARY_STATUSES, MEDIA_TYPES, type LibraryStatus, type MediaType } from "./types";

/** Nom au pluriel, pour les titres et les filtres. */
export const TYPE_LABELS: Record<MediaType, string> = {
  movie: "Films",
  tv: "Séries",
  anime: "Animes",
  manga: "Mangas",
  game: "Jeux",
  comic: "Comics",
};

/** Nom au singulier, pour la pastille sur une affiche. */
export const TYPE_SINGULAR: Record<MediaType, string> = {
  movie: "Film",
  tv: "Série",
  anime: "Anime",
  manga: "Manga",
  game: "Jeu",
  comic: "Comic",
};

/** Adresse de la page de chaque type : /films, /series… */
export const TYPE_SLUGS: Record<MediaType, string> = {
  movie: "films",
  tv: "series",
  anime: "animes",
  manga: "mangas",
  game: "jeux",
  comic: "comics",
};

export function typeFromSlug(slug: string | undefined): MediaType | null {
  return MEDIA_TYPES.find((t) => TYPE_SLUGS[t] === slug) ?? null;
}

/** Valeur du statut dans l'adresse (?statut=…), indépendante du libellé affiché. */
export const STATUS_SLUGS: Record<LibraryStatus, string> = {
  planned: "prevu",
  in_progress: "en-cours",
  on_hold: "en-pause",
  completed: "termine",
  dropped: "abandonne",
  played: "joue",
  wishlist: "envies",
};

export function statusFromSlug(slug: string | undefined): LibraryStatus | null {
  return LIBRARY_STATUSES.find((s) => STATUS_SLUGS[s] === slug) ?? null;
}

/** Ordre d'affichage des statuts dans les filtres. */
export const STATUS_ORDER: LibraryStatus[] = ["in_progress", "planned", "wishlist", "completed", "played", "on_hold", "dropped"];

/** Watchlist pour ce qu'on regarde, backlog pour ce qu'on lit ou joue. */
const PLANNED: Record<MediaType, string> = {
  movie: "Watchlist",
  tv: "Watchlist",
  anime: "Watchlist",
  manga: "Backlog",
  game: "Backlog",
  comic: "Backlog",
};

const COMPLETED: Record<MediaType, [singular: string, plural: string]> = {
  movie: ["Vu", "Vus"],
  tv: ["Vue", "Vues"],
  anime: ["Vu", "Vus"],
  manga: ["Lu", "Lus"],
  game: ["Terminé", "Terminés"], // « Joué » est un statut à part (joué sans être terminé)
  comic: ["Lu", "Lus"],
};

/** Libellé d'un statut pour un type donné (« À lire », « Vus »…), ou tous types confondus si type = null. */
/** `isolated` : comic en numéros isolés, lu → « Lu (numéros isolés) ». */
export function statusLabel(status: LibraryStatus, type: MediaType | null, plural = false, isolated = false): string {
  if (isolated && status === "completed" && type === "comic") return plural ? "Lus (numéros isolés)" : "Lu (numéros isolés)";
  switch (status) {
    case "planned":
      return type ? PLANNED[type] : "Watchlist / Backlog";
    case "in_progress":
      return "En cours";
    case "on_hold":
      return "En pause";
    case "completed":
      return type ? COMPLETED[type][plural ? 1 : 0] : plural ? "Terminés" : "Terminé";
    case "dropped":
      return plural ? "Abandonnés" : "Abandonné";
    case "played":
      return plural ? "Joués" : "Joué";
    case "wishlist":
      return "Envies";
  }
}

/** Libellé du bouton d'ajout (« + Watchlist », « + Backlog »). */
export const plannedLabel = (type: MediaType) => PLANNED[type];

/** Note sur 10 (base) → « 4,5 » étoiles. */
export function starsLabel(rating: number | null): string | null {
  if (rating === null) return null;
  return (rating / 2).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

/** 4530 secondes → « 1:15:30 ». */
export function clockLabel(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** 135 minutes → « 2 h 15 ». */
export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/** « 2025-10-12 » ou « 2025-10-12T20:00:00Z » → « 12 oct. 2025 ». */
export function dateLabel(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

const COMPLETED_VERB: Record<MediaType, string> = { movie: "Vu", tv: "Vue", anime: "Vu", manga: "Lu", game: "Joué", comic: "Lu" };

/**
 * Ligne affichée sous une affiche selon le tri choisi (« Ajouté le 12 oct. 2025 », « Vu 3 fois »…).
 * null quand l'information est déjà visible (titre, année, note).
 */
export function sortDetail(sort: string, type: MediaType, value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  switch (sort) {
    case "ajout":
      return `Ajouté le ${dateLabel(String(value))}`;
    case "activite":
      return `Activité : ${dateLabel(String(value))}`;
    case "fin":
      return `${COMPLETED_VERB[type]} le ${dateLabel(String(value))}`;
    case "visionnages":
      return `${COMPLETED_VERB[type]} ${value} fois`;
    case "duree": {
      const n = Number(value);
      if (type === "movie") return durationLabel(n);
      if (type === "game") return `≈ ${durationLabel(n)}`;
      if (type === "manga") return `${n} chapitre${n > 1 ? "s" : ""}`;
      return `${n} épisode${n > 1 ? "s" : ""}`;
    }
    default:
      return null;
  }
}

/**
 * Nom d'épisode à partir du titre Letterboxd (« Sherlock: The Great Game »),
 * sans le nom de la série quand il est en tête (« The Great Game »).
 */
export function episodeName(note: string, seriesTitles: (string | null)[]): string {
  const lower = note.toLowerCase();
  for (const title of seriesTitles) {
    if (!title) continue;
    const t = title.toLowerCase();
    if (lower.startsWith(t)) {
      const rest = note.slice(title.length).replace(/^\s*[:\-–—]\s*/, "").trim();
      if (rest) return rest;
    }
  }
  return note;
}

/** Adresse de la fiche d'une œuvre : /oeuvre/films/550 (le type dans l'adresse, l'identifiant de la source). */
export const ficheHref = (type: MediaType, externalId: string | null) =>
  externalId ? `/oeuvre/${TYPE_SLUGS[type]}/${externalId}` : `/${TYPE_SLUGS[type]}`;

/** Page d'un épisode de série : /oeuvre/series/1399/saison/1/episode/5. */
export const episodeHref = (tvId: string, season: number, episode: number) => `${ficheHref("tv", tvId)}/saison/${season}/episode/${episode}`;

/** Page d'un épisode d'anime (numéroté comme sur MyAnimeList) : /oeuvre/animes/21/episode/5. */
export const animeEpisodeHref = (malId: string, episode: number) => `${ficheHref("anime", malId)}/episode/${episode}`;

/** Page d'un numéro de comic (tel qu'affiché par Comic Vine) : /oeuvre/comics/796/numero/742, …/numero/Annual%201. */
export const issueHref = (comicId: string, label: string) => `${ficheHref("comic", comicId)}/numero/${encodeURIComponent(label)}`;

/** Où on en est, en une ligne : « S08E05 · ⏸ 12:34 », « T. 5 · Ch. 42 · p. 12 », « 3 sessions · 4 h 30 · Velen »… */
/** Numéro d'un comic : 42 → « #42 », 1.5 → « #1,5 ». */
export const issueLabel = (n: number) => `#${n.toLocaleString("fr-FR")}`;

export function positionLine(p: {
  type: MediaType;
  status: LibraryStatus;
  currentSeason: number | null;
  currentEpisode: number | null;
  currentChapter: number | null;
  currentVolume?: number | null;
  pauseSeconds: number | null;
  pausePage: number | null;
  sessionsCount?: number;
  playtimeMinutes?: number | null;
  gameCheckpoint?: string | null;
}): string {
  const parts: string[] = [];
  const pad = (n: number) => String(n).padStart(2, "0");
  if (p.type === "tv") parts.push(`S${pad(p.currentSeason ?? 1)}E${pad(p.currentEpisode ?? 1)}`);
  if (p.type === "anime") parts.push(`Ép. ${p.currentEpisode ?? 1}`);
  if (p.type === "manga" && p.currentVolume) parts.push(`T. ${p.currentVolume}`);
  if (p.type === "manga") parts.push(`Ch. ${(p.currentChapter ?? 1).toLocaleString("fr-FR")}`);
  if (p.type === "comic") parts.push(issueLabel(p.currentChapter ?? 1));
  if (p.pauseSeconds !== null) parts.push(`⏸ ${clockLabel(p.pauseSeconds)}`);
  if (p.pausePage !== null) parts.push(`p. ${p.pausePage}`);
  if (p.type === "game") {
    if (p.sessionsCount) parts.push(`${p.sessionsCount} session${p.sessionsCount > 1 ? "s" : ""}`);
    if (p.playtimeMinutes) parts.push(durationLabel(p.playtimeMinutes));
    if (p.gameCheckpoint) parts.push(p.gameCheckpoint);
  }
  if (p.type === "movie" && p.pauseSeconds === null) parts.push("À regarder");
  return parts.filter(Boolean).join(" · ");
}

/** Page « Ajouter une œuvre » (recherche), préremplie : le texte cherché et, si on vient d'une page de type, ce seul type. */
export function addSearchHref(search: string | null | undefined, type: MediaType | null): string {
  const params = new URLSearchParams();
  const q = (search ?? "").trim().slice(0, 200);
  if (q) params.set("q", q);
  if (type) params.set("types", type);
  const query = params.toString();
  return `/recherche${query ? `?${query}` : ""}`;
}
