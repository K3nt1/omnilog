// Construit le SQL des tables anime_episode_map (migration 0037) et anime_movie_map (0038) depuis AniBridge mappings
// (licence MIT, https://github.com/anibridge/anibridge-mappings) : seulement les liens MyAnimeList → saison ou film TMDB.
// Usage : node scripts/episodes-animes/build.mjs sortie.sql [mappings.json local]
import { readFileSync, writeFileSync } from "node:fs";

const URL = "https://github.com/anibridge/anibridge-mappings/releases/download/v3/mappings.min.json";

/** « 13-22 » → [13, 22] ; « 1156- » → [1156, null] ; « 5 » → [5, 5]. */
export function parseRange(text) {
  const m = /^(\d+)(?:-(\d*))?$/.exec(text);
  if (!m) return null;
  const from = Number(m[1]);
  const to = m[2] === undefined ? from : m[2] === "" ? null : Number(m[2]);
  return from >= 1 && (to === null || to >= from) ? [from, to] : null;
}

/**
 * Lignes { mal, tmdb, season, malFrom, malTo, tmdbFrom } d'une source MAL. Cibles découpées (« 1-6,8-13 ») :
 * une ligne par morceau ; cibles à proportion (« |2 ») : ignorées (un épisode MAL = un épisode TMDB ici).
 */
export function rowsFor(mal, targets) {
  const rows = [];
  for (const [descriptor, ranges] of Object.entries(targets)) {
    const d = /^tmdb_show:(\d+):s(\d+)$/.exec(descriptor);
    if (!d) continue;
    const [tmdb, season] = [Number(d[1]), Number(d[2])];
    for (const [source, target] of Object.entries(ranges)) {
      if (typeof target !== "string" || target.includes("|")) continue;
      const src = parseRange(source);
      const parts = target.split(",").map(parseRange);
      if (!src || parts.some((p) => !p)) continue;
      let cursor = src[0];
      for (const [i, [tFrom, tTo]] of parts.entries()) {
        const last = i === parts.length - 1;
        if (tTo === null) {
          if (!last) break;
          rows.push({ mal, tmdb, season, malFrom: cursor, malTo: src[1], tmdbFrom: tFrom });
          break;
        }
        const length = tTo - tFrom + 1;
        const malTo = cursor + length - 1;
        if (src[1] !== null && malTo > src[1]) break; // longueurs incohérentes : on s'arrête là
        rows.push({ mal, tmdb, season, malFrom: cursor, malTo, tmdbFrom: tFrom });
        cursor = malTo + 1;
      }
    }
  }
  return rows;
}

/** Films TMDB d'une source MAL. */
export function moviesFor(mal, targets) {
  return Object.keys(targets).flatMap((descriptor) => {
    const d = /^tmdb_movie:(\d+)$/.exec(descriptor);
    return d ? [{ mal, tmdb: Number(d[1]) }] : [];
  });
}

export function buildSql(mappings) {
  const rows = [];
  const movies = new Map();
  for (const [key, targets] of Object.entries(mappings)) {
    const m = /^mal:(\d+)$/.exec(key);
    if (!m) continue;
    rows.push(...rowsFor(Number(m[1]), targets));
    for (const movie of moviesFor(Number(m[1]), targets)) movies.set(`${movie.tmdb}:${movie.mal}`, movie);
  }
  const seen = new Set();
  const unique = rows.filter((r) => {
    const k = `${r.mal}:${r.season}:${r.malFrom}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
  const lines = ["DELETE FROM anime_episode_map;"];
  for (let i = 0; i < unique.length; i += 400) {
    const values = unique
      .slice(i, i + 400)
      .map((r) => `(${r.mal},${r.tmdb},${r.season},${r.malFrom},${r.malTo ?? "NULL"},${r.tmdbFrom})`)
      .join(",");
    lines.push(`INSERT INTO anime_episode_map (mal_id, tmdb_id, tmdb_season, mal_from, mal_to, tmdb_from) VALUES ${values};`);
  }
  lines.push("DELETE FROM anime_movie_map;");
  const films = [...movies.values()];
  for (let i = 0; i < films.length; i += 400) {
    const values = films.slice(i, i + 400).map((r) => `(${r.tmdb},${r.mal})`).join(",");
    lines.push(`INSERT INTO anime_movie_map (tmdb_id, mal_id) VALUES ${values};`);
  }
  return { sql: lines.join("\n") + "\n", count: unique.length, movies: films.length };
}

async function main() {
  const [out, local] = process.argv.slice(2);
  if (!out) throw new Error("Usage : node scripts/episodes-animes/build.mjs sortie.sql [mappings.json]");
  const text = local ? readFileSync(local, "utf8") : await (await fetch(URL)).text();
  const { sql, count, movies } = buildSql(JSON.parse(text));
  if (count < 1000) throw new Error(`Seulement ${count} correspondances : fichier source suspect, rien n'est écrit.`);
  writeFileSync(out, sql);
  console.log(`${count} correspondances d'épisodes et ${movies} films écrits dans ${out}`);
}

// Lancé en ligne de commande (et pas importé par un test).
if (process.argv[1]?.endsWith("build.mjs")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
