// Logique d'import côté serveur : une œuvre à la fois, appelée par /api/import.
import type { UserId } from "../user";
import {
  findImportLinks,
  findOtherImportLink,
  insertImportedLogs,
  saveImportLink,
  setExternalLinkIfAbsent,
  upsertImportedEntry,
  upsertMedia,
  type ImportedLog,
  type ImportLink,
} from "../library";
import { allIssuesRead, nextUnreadIssue } from "../comic-progress";
import { filterVolumeHits, getComicVineDetails, searchVolumeHits, type VolumeHit } from "../sources/comicvine";
import { SourceError } from "../sources/http";
import { getMalDetails, searchMal } from "../sources/mal";
import { importAsAnime, looksAnime, malIdsForTmdb, tmdbLooksAnime } from "../anime-route";
import { getTmdbDetails, searchTmdbMovieHits, searchTmdbTvHits, tmdbPosterUrl, type TmdbMovieHit } from "../sources/tmdb";
import { yearOf, type LibraryStatus } from "../types";
import { letterboxdAddedDate } from "./added-date";
import { pickComic } from "./locg-match";
import { pickMatch } from "./match";
import {
  letterboxdLinkKey,
  type ComicCandidate,
  type ImportItemResult,
  type LetterboxdFilm,
  type LetterboxdWatch,
  type LocgSeries,
  type MalImportItem,
  type MatchCandidate,
} from "./types";

/** Exécute `run` sur chaque élément, avec au plus `limit` appels simultanés, dans l'ordre d'origine. */
export async function mapLimit<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const errorMessage = (error: unknown) =>
  error instanceof SourceError ? error.message : error instanceof Error ? error.message : "Erreur inattendue";

/** Étoiles Letterboxd (0,5 à 5) -> note sur 10. */
const starsToTen = (stars: number | null) => (stars === null ? null : Math.min(10, Math.max(1, Math.round(stars * 2))));

/**
 * Prochain épisode / chapitre à consommer d'après ce qui a déjà été vu ou lu.
 * Terminé -> null ; rien vu -> 1 si "en cours", sinon null ; total atteint -> on reste sur le dernier.
 */
export function nextPosition(status: LibraryStatus, progress: number, total: number | null): number | null {
  if (status === "completed") return null;
  if (progress <= 0) return status === "in_progress" ? 1 : null;
  if (total !== null && progress >= total) return total;
  return progress + 1;
}

// ---------------------------------------------------------------------
// MyAnimeList : correspondance exacte par ID
// ---------------------------------------------------------------------

export async function importMalItem(env: CloudflareEnv, userId: UserId, item: MalImportItem): Promise<ImportItemResult> {
  try {
    const details = await getMalDetails(env.MAL_CLIENT_ID, item.kind, item.malId);
    const mediaId = await upsertMedia(env.DB, details);
    await saveImportLink(env.DB, "mal", item.key, mediaId);
    const total = (item.kind === "anime" ? details.totalEpisodes : details.totalChapters) ?? item.total;
    const position = nextPosition(item.status, item.progress, total);
    await upsertImportedEntry(env.DB, userId, mediaId, item.kind, {
      status: item.status,
      rating: item.score,
      review: null,
      isFavorite: false,
      currentEpisode: item.kind === "anime" ? position : null,
      currentChapter: item.kind === "manga" ? position : null,
      currentVolume:
        item.kind === "manga" && item.volumes !== undefined ? nextPosition(item.status, item.volumes, details.totalVolumes) : null,
      startedAt: item.startDate,
      completedAt: item.status === "completed" ? item.finishDate : null,
      addedAt: null, // l'export MAL ne donne pas de date d'ajout
    });
    return { key: item.key, label: details.title, status: "imported" };
  } catch (error) {
    return { key: item.key, label: item.title, status: "error", message: errorMessage(error) };
  }
}

// ---------------------------------------------------------------------
// Letterboxd : correspondance TMDB par titre + année
// ---------------------------------------------------------------------

const toCandidate = (hit: TmdbMovieHit, mediaType: "movie" | "tv" = "movie"): MatchCandidate => ({
  tmdbId: String(hit.id),
  mediaType,
  title: hit.title,
  originalTitle: hit.original_title !== hit.title ? hit.original_title : null,
  year: yearOf(hit.release_date),
  posterUrl: tmdbPosterUrl(hit.poster_path),
});

const latest = (watches: LetterboxdWatch[]) =>
  [...watches].sort((a, b) => (a.watchedDate ?? "").localeCompare(b.watchedDate ?? "")).at(-1) ?? null;

/**
 * Import d'une entrée Letterboxd, ou d'un titre JustWatch (`source` = "justwatch" : titres dans la langue du compte
 * JustWatch, films ou séries, sans journal ni note).
 */
export async function importLetterboxdFilm(
  env: CloudflareEnv,
  userId: UserId,
  film: LetterboxdFilm,
  known: ImportLink | undefined,
  source: "letterboxd" | "justwatch" = "letterboxd",
): Promise<ImportItemResult> {
  const label = film.year ? `${film.name} (${film.year})` : film.name;
  const linkKey = letterboxdLinkKey(film);
  const siteName = source === "justwatch" ? "JustWatch" : "Letterboxd";
  // Déjà relié (relance) : on garde l'œuvre et son type. Une série validée à la main
  // n'a plus de forceType à la relance, il ne faut pas la retraiter comme un film.
  const reuse = film.forceTmdbId || film.forceMalId ? undefined : known;
  const last = latest(film.watches);
  const lastReview = latest(film.watches.filter((w) => w.review));
  // Anime (v1.1) : rangé dans Animes, d'après MyAnimeList.
  const asAnime = async (malIds: number[]): Promise<ImportItemResult> => {
    const entries = await importAsAnime(env, userId, {
      malIds,
      status: film.status,
      rating: starsToTen(film.rating),
      review: lastReview?.review ?? null,
      isFavorite: film.liked,
      completedAt: film.status === "completed" ? (last?.watchedDate ?? film.addedDate) : null,
      addedAt: letterboxdAddedDate(film),
    });
    await saveImportLink(env.DB, source, linkKey, entries[0].mediaId);
    // Film d'animation (une seule entrée) : son journal Letterboxd suit, chaque visionnage devient « terminé ».
    if (entries.length === 1 && film.watches.length > 0) {
      await insertImportedLogs(
        env.DB,
        entries[0].entryId,
        film.watches.map((watch) => ({
          kind: "complete",
          rating: starsToTen(watch.rating),
          review: watch.review,
          tags: watch.tags,
          externalRef: watch.ref,
          loggedAt: watch.watchedDate ? `${watch.watchedDate}T00:00:00.000Z` : new Date().toISOString(),
          note: null,
        })),
      );
    }
    const names = entries.length > 1 ? `${entries[0].title} (+${entries.length - 1})` : entries[0].title;
    return { key: film.key, label: `${names} → Animes`, status: reuse ? "updated" : "imported", animeEntries: entries.length };
  };
  try {
    if (film.forceMalId) return await asAnime([Number(film.forceMalId)]);
    // Relance d'un titre déjà rangé dans Animes : on met juste l'entrée à jour.
    if (reuse?.type === "anime") {
      await upsertImportedEntry(env.DB, userId, reuse.mediaId, "anime", {
        status: film.status,
        rating: starsToTen(film.rating),
        review: lastReview?.review ?? null,
        isFavorite: film.liked,
        currentEpisode: null,
        currentChapter: null,
        startedAt: null,
        completedAt: film.status === "completed" ? (last?.watchedDate ?? film.addedDate) : null,
        addedAt: letterboxdAddedDate(film),
      });
      return { key: film.key, label: `${label} → Animes`, status: "updated", animeEntries: 1 };
    }
  } catch (error) {
    return { key: film.key, label, status: "error", message: errorMessage(error) };
  }
  // (Sinon, fiche TMDB : film ou série.)
  const type = (reuse?.type ?? film.forceType ?? film.typeHint ?? "movie") as "movie" | "tv";
  // Une série Letterboxd est presque toujours un épisode (« Sherlock: The Great Game ») : pas rangée dans Animes.
  const routeAnime = !film.keepTmdb && !(source === "letterboxd" && type === "tv");
  try {
    let mediaId = reuse?.mediaId;
    let title = label;
    let tmdbId: string | undefined = film.forceTmdbId;
    let candidates: MatchCandidate[] = [];
    let matchHit: TmdbMovieHit | null = null;

    if (mediaId === undefined) {
      if (!tmdbId) {
        // JustWatch : titres dans la langue du compte (français le plus souvent), séries comprises.
        const search = (year: number | null, language?: string) =>
          type === "tv"
            ? searchTmdbTvHits(env.TMDB_API_TOKEN, film.name, year, language)
            : searchTmdbMovieHits(env.TMDB_API_TOKEN, film.name, year, language ?? (source === "justwatch" ? "fr-FR" : "en-US"));
        let hits = await search(film.year);
        if (hits.length === 0 && film.year !== null) {
          hits = await search(null);
        }
        let outcome = pickMatch(film.name, film.year, hits);
        // JustWatch réglé en anglais (ou titre resté en anglais) : un second essai en anglais.
        if (!outcome.match && source === "justwatch") {
          const english = await search(film.year, "en-US");
          const second = pickMatch(film.name, film.year, english);
          if (second.match) outcome = second;
          else if (hits.length === 0) hits = english;
        }
        candidates = outcome.candidates.map((hit) => toCandidate(hit, type));
        if (!outcome.match) {
          return { key: film.key, label, status: hits.length > 0 ? "ambiguous" : "not_found", candidates };
        }
        tmdbId = String(outcome.match.id);
        matchHit = outcome.match;
      }
      if (routeAnime) {
        const malIds = await malIdsForTmdb(env.DB, type, tmdbId);
        if (malIds.length > 0) return await asAnime(malIds);
        // Pas dans la correspondance, mais ça y ressemble : à vérifier (anime MyAnimeList, ou garder la fiche TMDB).
        const anime = matchHit
          ? looksAnime(matchHit.genre_ids ?? [], matchHit.original_language, matchHit.origin_country ?? [])
          : await tmdbLooksAnime(env.TMDB_API_TOKEN, type, tmdbId);
        if (anime) {
          const found = await searchMal(env.MAL_CLIENT_ID, "anime", film.name).catch(() => []);
          return {
            key: film.key,
            label,
            status: "ambiguous",
            animeCheck: true,
            tmdbId,
            tmdbType: type,
            candidates: found.slice(0, 6).map((r) => ({
              tmdbId: r.externalId,
              mediaType: "anime",
              title: r.title,
              originalTitle: r.originalTitle,
              year: r.year,
              posterUrl: r.posterUrl,
            })),
          };
        }
      }
      const details = await getTmdbDetails(env.TMDB_API_TOKEN, type, tmdbId);
      mediaId = await upsertMedia(env.DB, details);
      title = details.title;

      // Deux films Letterboxd différents sur la même fiche TMDB : presque toujours une erreur
      // de correspondance (remake, homonyme). On demande confirmation au lieu de fusionner.
      // Pour une série, c'est normal (épisodes listés séparément sur Letterboxd).
      if (type === "movie" && !film.allowMerge) {
        const other = await findOtherImportLink(env.DB, source, mediaId, linkKey);
        if (other) {
          return {
            key: film.key,
            label,
            status: "conflict",
            message: `TMDB associe ce film à « ${title} », déjà rattaché à une autre entrée ${siteName}.`,
            candidates,
            tmdbId,
            tmdbType: type,
            conflictWith: other,
          };
        }
      }
    }

    await saveImportLink(env.DB, source, linkKey, mediaId);
    if (film.uri) await setExternalLinkIfAbsent(env.DB, mediaId, "letterboxd", film.uri);

    const entryId = await upsertImportedEntry(env.DB, userId, mediaId, type, {
      status: film.status,
      rating: starsToTen(film.rating),
      review: lastReview?.review ?? null,
      isFavorite: film.liked,
      currentEpisode: null,
      currentChapter: null,
      startedAt: null,
      completedAt: film.status === "completed" ? (last?.watchedDate ?? film.addedDate) : null,
      addedAt: letterboxdAddedDate(film),
    });

    const logs: ImportedLog[] = film.watches.map((watch) => ({
      kind: type === "tv" ? "episode" : "movie",
      rating: starsToTen(watch.rating),
      review: watch.review,
      tags: watch.tags,
      externalRef: watch.ref,
      loggedAt: watch.watchedDate ? `${watch.watchedDate}T00:00:00.000Z` : new Date().toISOString(),
      note: type === "tv" ? film.name : null, // nom de l'épisode
    }));
    // Épisode marqué vu sans date dans le journal : un visionnage quand même, pour savoir lequel a été vu.
    if (source === "letterboxd" && type === "tv" && logs.length === 0 && film.status === "completed") {
      const date = letterboxdAddedDate(film);
      logs.push({
        kind: "episode",
        rating: starsToTen(film.rating),
        review: null,
        tags: [],
        externalRef: `${linkKey}#vu`,
        loggedAt: date ? `${date}T00:00:00.000Z` : new Date().toISOString(),
        note: film.name,
      });
    }
    await insertImportedLogs(env.DB, entryId, logs);

    const reused = reuse !== undefined;
    return { key: film.key, label: title, status: reused ? "updated" : "imported", tmdbId, tmdbType: type };
  } catch (error) {
    return { key: film.key, label, status: "error", message: errorMessage(error) };
  }
}

export async function importLetterboxdBatch(
  env: CloudflareEnv,
  userId: UserId,
  films: LetterboxdFilm[],
  source: "letterboxd" | "justwatch" = "letterboxd",
): Promise<ImportItemResult[]> {
  const known = await findImportLinks(env.DB, source, films.map(letterboxdLinkKey));
  return mapLimit(films, 3, (film) => importLetterboxdFilm(env, userId, film, known.get(letterboxdLinkKey(film)), source));
}

export function importMalBatch(env: CloudflareEnv, userId: UserId, items: MalImportItem[]): Promise<ImportItemResult[]> {
  return mapLimit(items, 2, (item) => importMalItem(env, userId, item));
}

// ---------------------------------------------------------------------
// League of Comic Geeks : correspondance Comic Vine par nom + année + éditeur
// ---------------------------------------------------------------------

const toComicCandidate = (h: VolumeHit): ComicCandidate => ({
  comicId: String(h.id),
  title: h.name,
  year: h.year,
  publisher: h.publisher,
  issueCount: h.issueCount,
  posterUrl: h.posterUrl,
});

/**
 * Statut d'une série d'après les numéros lus :
 * lue si tous les numéros (#1 au dernier) d'une série terminée sont lus, en cours après le plus haut numéro lu, sinon backlog.
 */
export function locgProgress(
  read: number[],
  media: { totalChapters: number | null; isOngoing: boolean },
): { status: LibraryStatus; currentChapter: number | null } {
  if (read.length === 0) return { status: "planned", currentChapter: null };
  const highest = Math.max(...read);
  // Série terminée dont chaque numéro de #1 au dernier est lu → série lue (les numéros #0, #1.5… ne comptent pas).
  // Lire seulement la fin (Detective Comics #871 à #881) ne suffit pas.
  if (!media.isOngoing && allIssuesRead(read, media.totalChapters)) return { status: "completed", currentChapter: highest };
  // Prochain numéro non lu, jamais au-delà du dernier.
  return { status: "in_progress", currentChapter: nextUnreadIssue(read, highest, media.totalChapters) ?? Math.floor(highest) + 1 };
}

export async function importLocgSeries(env: CloudflareEnv, userId: UserId, series: LocgSeries, known: ImportLink | undefined): Promise<ImportItemResult> {
  const label = series.label;
  const reuse = series.forceComicId ? undefined : known;
  try {
    let mediaId = reuse?.mediaId;
    let comicId = series.forceComicId;
    if (mediaId === undefined) {
      if (!comicId) {
        let hits = await searchVolumeHits(env, series.name);
        let outcome = pickComic(series, hits);
        // Nom très courant (« Batman ») : la bonne série peut manquer aux 20 premiers résultats.
        if (!outcome.match) {
          hits = [...hits, ...(await filterVolumeHits(env, series.name).catch(() => []))];
          outcome = pickComic(series, hits);
        }
        if (!outcome.match) {
          return {
            key: series.key,
            label,
            status: outcome.candidates.length > 0 ? "ambiguous" : "not_found",
            comicCandidates: outcome.candidates.map(toComicCandidate),
          };
        }
        comicId = String(outcome.match.id);
      }
      mediaId = await upsertMedia(env.DB, await getComicVineDetails(env, comicId));
    }
    await saveImportLink(env.DB, "locg", series.key, mediaId);

    const media = await env.DB.prepare("SELECT title, external_id, total_chapters, is_ongoing FROM media WHERE id = ?")
      .bind(mediaId)
      .first<{ title: string; external_id: string; total_chapters: number | null; is_ongoing: number }>();
    if (!media) throw new Error("Série introuvable après l'enregistrement");
    const read = series.issues.filter((i) => i.read);
    // Série déjà suivie dans Omnilog : position et statut d'une série suivie. Sinon (nouvelle série, ou réglée
    // en numéros isolés) : « Lu (numéros isolés) » dès un numéro lu, backlog sinon.
    const existing = await env.DB.prepare("SELECT follows_series FROM library_entries WHERE user_id = ? AND media_id = ?")
      .bind(userId, mediaId)
      .first<{ follows_series: number }>();
    const follows = existing?.follows_series === 1;
    const { status, currentChapter } = follows
      ? locgProgress(read.map((i) => i.number), { totalChapters: media.total_chapters, isOngoing: media.is_ongoing === 1 })
      : { status: (read.length > 0 ? "completed" : "planned") as LibraryStatus, currentChapter: null };
    const entryId = await upsertImportedEntry(env.DB, userId, mediaId, "comic", {
      followsSeries: 0,
      status,
      rating: null, // LoCG note les numéros, pas la série
      review: null,
      isFavorite: false,
      currentEpisode: null,
      currentChapter,
      startedAt: null,
      completedAt: null,
      addedAt: null, // l'export ne donne pas de date d'ajout
    });
    // Un numéro lu = une lecture au journal, sans date (l'export n'en donne pas), avec sa note.
    const now = new Date().toISOString();
    await insertImportedLogs(
      env.DB,
      entryId,
      read.map((issue) => ({
        kind: "chapter",
        chapter: issue.number,
        rating: starsToTen(issue.rating),
        review: null,
        tags: [],
        externalRef: `${series.key}#${issue.number}`,
        loggedAt: now,
        note: null,
        undated: true,
      })),
    );
    return { key: series.key, label: media.title, status: reuse ? "updated" : "imported", comicId: media.external_id };
  } catch (error) {
    return { key: series.key, label, status: "error", message: errorMessage(error) };
  }
}

export async function importLocgBatch(env: CloudflareEnv, userId: UserId, items: LocgSeries[]): Promise<ImportItemResult[]> {
  const known = await findImportLinks(env.DB, "locg", items.map((s) => s.key));
  // Deux à la fois : Comic Vine surveille les rafales de requêtes.
  return mapLimit(items, 2, (series) => importLocgSeries(env, userId, series, known.get(series.key)));
}
