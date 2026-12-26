// Page d'un épisode de série : /oeuvre/series/1399/saison/1/episode/5
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EpisodeActions } from "@/components/fiche/SeasonList";
import { UnitView, type UnitNav } from "@/components/fiche/UnitView";
import { withUsage } from "@/lib/api-usage";
import { requirePageUser } from "@/lib/auth";
import { getEpisodeLogs, getStoredFiche } from "@/lib/entry";
import { getFiche, type MediaFiche } from "@/lib/fiche";
import { matchEpisodes } from "@/lib/fiche/episodes";
import { getTmdbSeason } from "@/lib/fiche/tmdb";
import { dateLabel, durationLabel, episodeHref, ficheHref } from "@/lib/labels";
import { SourceError } from "@/lib/sources/http";
import { friendsOnUnit, myUnitLogs } from "@/lib/unit-page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ type: string; id: string; season: string; episode: string }> };

const pad = (n: number) => String(n).padStart(2, "0");
const code = (season: number, episode: number) => `S${pad(season)}E${pad(episode)}`;

function parse(p: Awaited<Props["params"]>): { id: string; season: number; episode: number } | null {
  const season = Number(p.season);
  const episode = Number(p.episode);
  if (p.type !== "series" || !/^\d{1,12}$/.test(p.id)) return null;
  if (!Number.isInteger(season) || season < 0 || season > 500 || !Number.isInteger(episode) || episode < 0 || episode > 100000) return null;
  return { id: p.id, season, episode };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = parse(await params);
  if (!p) return { title: "Introuvable" };
  const { env } = getCloudflareContext();
  const row = await env.DB.prepare("SELECT title FROM media WHERE type = 'tv' AND source = 'tmdb' AND external_id = ?").bind(p.id).first<{ title: string }>();
  return { title: `${row?.title ?? "Série"} · ${code(p.season, p.episode)}` };
}

/** Saisons dans l'ordre de la fiche : 1, 2, 3…, épisodes spéciaux (saison 0) à la fin. */
const ordered = (seasons: MediaFiche["seasons"]) => [...seasons].sort((a, b) => (a.seasonNumber || 1e6) - (b.seasonNumber || 1e6));

export default async function EpisodePage({ params }: Props) {
  const p = parse(await params);
  if (!p) notFound();
  const user = await requirePageUser();
  const { env } = getCloudflareContext();
  const data = await withUsage(env.DB, user.id, "saisons", async () => {
    const stored = await getStoredFiche(env.DB, user.id, "tv", p.id);
    let fiche: MediaFiche | null = null;
    let episodes: Awaited<ReturnType<typeof getTmdbSeason>>;
    try {
      [fiche, episodes] = await Promise.all([
        getFiche(env, "tv", p.id, stored.watchRegion).catch(() => null),
        getTmdbSeason(env.TMDB_API_TOKEN, p.id, p.season),
      ]);
    } catch (error) {
      if (error instanceof SourceError && error.status === 404) return null;
      throw error;
    }
    const index = episodes.findIndex((e) => e.number === p.episode);
    if (index < 0) return null;
    const [{ titles, logs: episodeLogs }, logs, friends] = await Promise.all([
      getEpisodeLogs(env.DB, user.id, p.id),
      myUnitLogs(env.DB, user.id, "tv", p.id, { kind: "episode", season: p.season, episode: p.episode }),
      friendsOnUnit(env.DB, user.id, "tv", p.id, { kind: "episode", season: p.season, episode: p.episode }),
    ]);
    const [episode] = matchEpisodes([episodes[index]], p.season, titles, episodeLogs);

    // Précédent / suivant : dans la saison, sinon dernier épisode de la saison d'avant / premier de la suivante.
    const seasons = ordered(fiche?.seasons ?? []);
    const at = seasons.findIndex((s) => s.seasonNumber === p.season);
    const nav = (season: number, n: number, title: string | null): UnitNav => ({ href: episodeHref(p.id, season, n), code: code(season, n), title });
    const before = episodes[index - 1];
    const after = episodes[index + 1];
    const prevSeason = at > 0 ? seasons[at - 1] : null;
    const nextSeason = at >= 0 && at < seasons.length - 1 ? seasons[at + 1] : null;
    // Saison voisine : chargée aussi (gardée en cache comme les autres), pour le titre de l'épisode.
    const edge = async (season: { seasonNumber: number } | null, pick: "first" | "last"): Promise<UnitNav | null> => {
      if (!season) return null;
      const list = await getTmdbSeason(env.TMDB_API_TOKEN, p.id, season.seasonNumber).catch(() => null);
      const e = list && list.length > 0 ? (pick === "first" ? list[0] : list[list.length - 1]) : null;
      return e ? nav(season.seasonNumber, e.number, e.name) : null;
    };
    const [prev, next] = await Promise.all([
      before ? nav(p.season, before.number, before.name) : edge(prevSeason, "last"),
      after ? nav(p.season, after.number, after.name) : edge(nextSeason, "first"),
    ]);

    const title = fiche?.title ?? stored.media?.title ?? "Série";
    return { stored, fiche, title, episode, logs, friends, prev, next };
  });
  if (!data) notFound();
  const { stored, fiche, title, episode, logs, friends, prev, next } = data;
  const entryId = stored.entry?.id ?? null;
  const seasonName = fiche?.seasons.find((s) => s.seasonNumber === p.season)?.name;

  return (
    <UnitView
      type="tv"
      work={{ title, href: ficheHref("tv", p.id), backdrop: fiche?.backdropUrl ?? stored.media?.backdropUrl ?? null }}
      code={code(p.season, p.episode)}
      title={episode.name}
      image={episode.stillUrl ? { url: episode.stillUrl, shape: "wide" } : null}
      meta={[
        seasonName ?? (p.season === 0 ? "Épisodes spéciaux" : `Saison ${p.season}`),
        episode.airDate ? dateLabel(episode.airDate) : null,
        episode.runtimeMinutes ? durationLabel(episode.runtimeMinutes) : null,
      ].filter((x): x is string => !!x)}
      overview={episode.overview}
      actions={entryId !== null ? <EpisodeActions key={episode.watched?.logId ?? "non-vu"} entryId={entryId} season={p.season} e={episode} /> : null}
      logs={logs}
      friends={friends}
      prev={prev}
      next={next}
      source={{ href: `https://www.themoviedb.org/tv/${p.id}/season/${p.season}/episode/${p.episode}`, label: "Voir sur TMDB" }}
    />
  );
}
