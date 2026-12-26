// Page d'un épisode d'anime (numéroté comme sur MyAnimeList) : /oeuvre/animes/21/episode/5
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EpisodeActions } from "@/components/fiche/SeasonList";
import { UnitView, type UnitNav } from "@/components/fiche/UnitView";
import { withUsage } from "@/lib/api-usage";
import { requirePageUser } from "@/lib/auth";
import { getStoredFiche } from "@/lib/entry";
import { getFiche, type MediaFiche } from "@/lib/fiche";
import { animeBlocks, blockEpisodes, getAnimeEpisodeLogs, matchAnimeEpisodes, type AnimeBlock } from "@/lib/fiche/anime-episodes";
import { animeEpisodeHref, dateLabel, durationLabel, ficheHref } from "@/lib/labels";
import { SourceError } from "@/lib/sources/http";
import { friendsOnUnit, myUnitLogs } from "@/lib/unit-page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ type: string; id: string; episode: string }> };

function parse(p: Awaited<Props["params"]>): { id: string; episode: number } | null {
  const episode = Number(p.episode);
  if (p.type !== "animes" || !/^\d{1,9}$/.test(p.id) || !Number.isInteger(episode) || episode < 1 || episode > 100000) return null;
  return { id: p.id, episode };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = parse(await params);
  if (!p) return { title: "Introuvable" };
  const { env } = getCloudflareContext();
  const row = await env.DB.prepare("SELECT title FROM media WHERE type = 'anime' AND source = 'mal' AND external_id = ?").bind(p.id).first<{ title: string }>();
  return { title: `${row?.title ?? "Anime"} · Épisode ${p.episode}` };
}

const inBlock = (b: AnimeBlock, n: number) => n >= b.from && (b.to === null || n <= b.to);

export default async function AnimeEpisodePage({ params }: Props) {
  const p = parse(await params);
  if (!p) notFound();
  const user = await requirePageUser();
  const { env } = getCloudflareContext();
  const data = await withUsage(env.DB, user.id, "saisons", async () => {
    const stored = await getStoredFiche(env.DB, user.id, "anime", p.id);
    const fiche: MediaFiche | null = await getFiche(env, "anime", p.id, stored.watchRegion).catch((error) => {
      if (error instanceof SourceError && error.status === 404 && !stored.media) throw error;
      return null;
    });
    const malId = Number(p.id);
    const blocks = await animeBlocks(
      env.DB,
      env.TMDB_API_TOKEN,
      malId,
      fiche?.releaseDate ?? stored.media?.releaseDate ?? null,
      fiche?.totalEpisodes ?? stored.media?.totalEpisodes ?? null,
    );
    const block = blocks.find((b) => inBlock(b, p.episode));
    if (!block) return null;
    const [episodes, logs, friends, animeLogs] = await Promise.all([
      blockEpisodes(env.DB, env.TMDB_API_TOKEN, malId, block),
      myUnitLogs(env.DB, user.id, "anime", p.id, { kind: "episode", season: null, episode: p.episode }),
      friendsOnUnit(env.DB, user.id, "anime", p.id, { kind: "episode", season: null, episode: p.episode }),
      getAnimeEpisodeLogs(env.DB, user.id, malId),
    ]);
    const raw = episodes.find((e) => e.number === p.episode);
    if (!raw) return null;
    const [episode] = matchAnimeEpisodes([raw], animeLogs);

    // Précédent / suivant : au bord du bloc, l'épisode voisin est dans le bloc d'à côté, chargé aussi (pour son titre).
    const neighbour = async (n: number) => {
      const own = episodes.find((e) => e.number === n);
      if (own) return own;
      const other = blocks.find((b) => b !== block && inBlock(b, n));
      if (!other) return null;
      const list = await blockEpisodes(env.DB, env.TMDB_API_TOKEN, malId, other).catch(() => null);
      return list?.find((e) => e.number === n) ?? { number: n, name: null };
    };
    const [before, after] = await Promise.all([p.episode > 1 ? neighbour(p.episode - 1) : null, neighbour(p.episode + 1)]);
    const nav = (e: { number: number; name: string | null } | null): UnitNav | null =>
      e ? { href: animeEpisodeHref(p.id, e.number), code: `Épisode ${e.number}`, title: e.name } : null;
    const prev = nav(before);
    const next = nav(after);
    return { stored, fiche, title: fiche?.title ?? stored.media?.title ?? "Anime", episode, logs, friends, prev, next };
  });
  if (!data) notFound();
  const { stored, fiche, title, episode, logs, friends, prev, next } = data;
  const entryId = stored.entry?.id ?? null;
  const badge = "rounded px-1.5 py-0.5 text-xs";

  return (
    <UnitView
      type="anime"
      work={{ title, href: ficheHref("anime", p.id), backdrop: fiche?.backdropUrl ?? stored.media?.backdropUrl ?? null }}
      code={`Épisode ${p.episode}`}
      title={episode.name}
      image={episode.stillUrl ? { url: episode.stillUrl, shape: "wide" } : null}
      meta={[episode.airDate ? dateLabel(episode.airDate) : null, episode.runtimeMinutes ? durationLabel(episode.runtimeMinutes) : null].filter((x): x is string => !!x)}
      badges={
        episode.filler || episode.recap ? (
          <>
            {episode.filler && <span className={`${badge} bg-amber-400/15 text-amber-200`}>Filler · hors de l&apos;histoire du manga</span>}
            {episode.recap && <span className={`${badge} bg-white/10 text-white/70`}>Récap</span>}
          </>
        ) : undefined
      }
      overview={episode.overview}
      actions={entryId !== null ? <EpisodeActions key={episode.watched?.logId ?? "non-vu"} entryId={entryId} season={0} e={episode} /> : null}
      logs={logs}
      friends={friends}
      prev={prev}
      next={next}
      source={{ href: `https://myanimelist.net/anime/${p.id}/_/episode/${p.episode}`, label: "Voir sur MyAnimeList" }}
    />
  );
}
