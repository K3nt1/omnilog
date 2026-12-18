// OMDb (https://www.omdbapi.com, clé gratuite : 1 000 appels / jour) : notes IMDb, Rotten Tomatoes et Metacritic
// d'une œuvre à partir de son identifiant IMDb. Gardées une semaine (une journée si OMDb ne connaît pas l'œuvre).
// La clé (secret OMDB_API_KEY) ne figure ni dans la clé de cache ni dans les messages d'erreur.
import type { FicheScore } from "../fiche/types";
import { cached } from "../source-cache";
import { fetchJson } from "./http";

interface OmdbTitle {
  Response: "True" | "False";
  imdbRating?: string;
  imdbVotes?: string;
  Metascore?: string;
  Ratings?: { Source: string; Value: string }[];
}

const DAY = 24 * 3600 * 1000;
const number = (text: string | undefined) => {
  const n = Number((text ?? "").replace(/[^\d.]/g, ""));
  return text && text !== "N/A" && Number.isFinite(n) && n > 0 ? n : null;
};

/** Notes OMDb → notes de fiche. `imdbLabel` : « IMDb », ou « IMDb · toute la série » pour un anime. */
export function omdbScores(t: OmdbTitle, imdbLabel = "IMDb"): FicheScore[] {
  if (t.Response !== "True") return [];
  const scores: FicheScore[] = [];
  const imdb = number(t.imdbRating);
  if (imdb !== null) scores.push({ source: imdbLabel, value: imdb, scale: 10, votes: number(t.imdbVotes), votesLabel: "votes", rank: null });
  const rt = number(t.Ratings?.find((r) => r.Source === "Rotten Tomatoes")?.Value);
  if (rt !== null) scores.push({ source: "Rotten Tomatoes", value: rt, scale: 100, votes: null, votesLabel: "", rank: null });
  const meta = number(t.Metascore);
  if (meta !== null) scores.push({ source: "Metacritic", value: meta, scale: 100, votes: null, votesLabel: "", rank: null });
  return scores;
}

/** Notes d'un titre IMDb (« tt0903747 »). Sans clé ou en cas d'échec : aucune note, la fiche s'affiche quand même. */
export async function getOmdbScores(db: D1Database | undefined, key: string | undefined, imdbId: string, imdbLabel?: string): Promise<FicheScore[]> {
  if (!key || !/^tt\d{5,10}$/.test(imdbId)) return [];
  try {
    const title = await cached<OmdbTitle>(
      db,
      `omdb:${imdbId}`,
      (t) => (t.Response === "True" ? 7 * DAY : DAY),
      () => {
        const url = new URL("https://www.omdbapi.com/");
        url.searchParams.set("i", imdbId);
        url.searchParams.set("apikey", key);
        return fetchJson<OmdbTitle>("OMDb", url);
      },
    );
    return omdbScores(title, imdbLabel);
  } catch (error) {
    console.error("OMDb en échec", imdbId, error instanceof Error ? error.message.replaceAll(key, "***") : "erreur");
    return [];
  }
}
