// Lit le fichier du script JustWatch (public/justwatch-export.js) et le convertit au format de l'import Letterboxd :
// même correspondance TMDB (titre + année), même écran de validation. Sans dépendance au navigateur (testable).
import { normalizeTitle } from "./match";
import type { JustWatchTitle, LetterboxdFilm } from "./types";

export interface JustWatchSummary {
  films: LetterboxdFilm[];
  counts: { movies: number; shows: number; watchlist: number; seen: number; liked: number };
}

const MAX_TITLES = 5000;

function readTitle(value: unknown): JustWatchTitle | null {
  const t = value as Record<string, unknown>;
  if (!t || typeof t.title !== "string" || !t.title.trim() || t.title.length > 300) return null;
  const year = typeof t.year === "number" && Number.isInteger(t.year) && t.year > 1870 && t.year < 2200 ? t.year : null;
  return {
    title: t.title.trim(),
    year,
    kind: t.kind === "show" ? "show" : "movie",
    watchlist: t.watchlist === true,
    seen: t.seen === true,
    liked: t.liked === true,
  };
}

/** Titres JustWatch → films (vu ou aimé : vu ; aimé : favori ❤ ; sinon watchlist). Le même titre relevé deux fois est fusionné. */
export function justWatchToFilms(titles: JustWatchTitle[]): LetterboxdFilm[] {
  const byKey = new Map<string, LetterboxdFilm>();
  for (const t of titles) {
    if (!t.watchlist && !t.seen && !t.liked) continue;
    const key = `jw:${t.kind}:${normalizeTitle(t.title)}|${t.year ?? ""}`;
    const done = t.seen || t.liked;
    const previous = byKey.get(key);
    byKey.set(key, {
      key,
      uri: null,
      name: t.title,
      year: t.year,
      status: done || previous?.status === "completed" ? "completed" : "planned",
      rating: null,
      liked: t.liked || previous?.liked === true,
      addedDate: null,
      watches: [],
      typeHint: t.kind === "show" ? "tv" : "movie",
    });
  }
  return [...byKey.values()];
}

/** Lit le fichier « justwatch-….json ». */
export function parseJustWatchExport(text: string): JustWatchSummary {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Fichier illisible : choisis le fichier justwatch-….json téléchargé par le script.");
  }
  const root = data as { format?: unknown; titles?: unknown };
  if (root?.format !== "omnilog-justwatch-1" || !Array.isArray(root.titles)) {
    throw new Error("Ce n'est pas un fichier du script JustWatch d'Omnilog.");
  }
  const titles = root.titles.slice(0, MAX_TITLES).flatMap((t) => readTitle(t) ?? []);
  const films = justWatchToFilms(titles);
  return {
    films,
    counts: {
      movies: films.filter((f) => f.typeHint === "movie").length,
      shows: films.filter((f) => f.typeHint === "tv").length,
      watchlist: films.filter((f) => f.status === "planned").length,
      seen: films.filter((f) => f.status === "completed").length,
      liked: films.filter((f) => f.liked).length,
    },
  };
}
