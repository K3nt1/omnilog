import type { Metadata } from "next";

export const metadata: Metadata = { title: "Crédits" };

const SOURCES: { name: string; url: string; what: string }[] = [
  { name: "TMDB", url: "https://www.themoviedb.org", what: "films et séries : fiches, affiches, saisons, notes, où regarder ; épisodes des animés" },
  { name: "JustWatch", url: "https://www.justwatch.com", what: "plateformes de streaming (« Où regarder », via TMDB)" },
  { name: "IGDB", url: "https://www.igdb.com", what: "jeux vidéo : fiches, jaquettes, plateformes, notes, DLC" },
  { name: "MyAnimeList", url: "https://myanimelist.net", what: "animés et mangas : fiches, notes, suites" },
  { name: "MangaDex", url: "https://mangadex.org", what: "chapitres et tomes des mangas" },
  { name: "AniList", url: "https://anilist.co", what: "prochains épisodes des animés en diffusion" },
  { name: "OMDb", url: "https://www.omdbapi.com", what: "notes IMDb, Rotten Tomatoes et Metacritic des films, séries et animés" },
  { name: "Jikan", url: "https://jikan.moe", what: "épisodes des animés (titres, filler, récap), depuis MyAnimeList" },
  { name: "AniBridge mappings", url: "https://github.com/anibridge/anibridge-mappings", what: "correspondance des épisodes d'animés entre MyAnimeList et TMDB (licence MIT)" },
  { name: "Comic Vine", url: "https://comicvine.gamespot.com", what: "comics : séries et numéros" },
];

/** Crédits : d'où viennent les fiches, les images et les notes. */
export default function CreditsPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold">Crédits</h1>
      <p className="text-white/70">
        Omnilog est un projet personnel, sans publicité ni but commercial. Les fiches, images et notes des œuvres viennent de ces
        services, qui restent propriétaires de leurs données ; Omnilog n&apos;est ni approuvé ni certifié par eux.
      </p>
      <ul className="space-y-3">
        {SOURCES.map((s) => (
          <li key={s.name} className="rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
            <a href={s.url} target="_blank" rel="noreferrer" className="font-semibold text-sky-300 hover:underline">
              {s.name} ↗
            </a>
            <p className="text-sm text-white/70">{s.what}</p>
          </li>
        ))}
      </ul>
      <p className="rounded-xl bg-white/5 p-4 text-sm ring-1 ring-white/10">
        This product uses the TMDB API but is not endorsed or certified by TMDB. Données de jeux fournies par IGDB.com. Données de
        comics fournies par Comic Vine.
      </p>
      <p className="text-sm text-white/50">
        Imports depuis Letterboxd, MyAnimeList, Backloggd, League of Comic Geeks et JustWatch : à partir des fichiers que tu exportes
        toi-même de ces sites (ou relèves avec un script, dans ton navigateur). AniList : ta liste publique, lue avec son API.
      </p>
    </main>
  );
}
