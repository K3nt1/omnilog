// GET /api/fiche/anime/21/episodes?debut=1999-10-20&total=1100 : blocs d'épisodes de l'anime (avec, pour chacun, combien tu en as vu).
// GET …/episodes?debut=…&total=…&de=62 : épisodes du bloc qui commence à l'épisode 62, avec tes visionnages.
// `debut` (date de début MAL) et `total` (nombre d'épisodes MAL) viennent de la fiche : de simples indices pour les blocs.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { withUsage } from "@/lib/api-usage";
import { requireUser } from "@/lib/auth";
import { animeBlocks, blockEpisodes, getAnimeEpisodeLogs, matchAnimeEpisodes } from "@/lib/fiche/anime-episodes";
import { SourceError } from "@/lib/sources/http";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  return withUsage(env.DB, userId, "saisons", async () => {
    const { id } = await params;
    const query = request.nextUrl.searchParams;
    const debut = query.get("debut");
    const total = Number(query.get("total"));
    const de = query.get("de");
    if (!/^\d{1,9}$/.test(id) || (de !== null && !/^\d{1,6}$/.test(de))) {
      return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
    }
    const malId = Number(id);
    const start = debut && /^\d{4}-\d{2}(-\d{2})?$/.test(debut) ? debut : null;
    const count = Number.isInteger(total) && total > 0 && total < 100000 ? total : null;
    try {
      const [blocks, logs] = await Promise.all([animeBlocks(env.DB, env.TMDB_API_TOKEN, malId, start, count), getAnimeEpisodeLogs(env.DB, userId, malId)]);
      if (de === null) {
        const seen = new Set(logs.map((l) => l.episode));
        return NextResponse.json(
          {
            blocks: blocks.map((b) => ({
              from: b.from,
              to: b.to,
              label: b.label,
              source: b.tmdb ? "tmdb" : "jikan",
              watched: [...seen].filter((n) => n !== null && n >= b.from && (b.to === null || n <= b.to)).length,
            })),
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
      const block = blocks.find((b) => b.from === Number(de));
      if (!block) return NextResponse.json({ error: "Bloc introuvable." }, { status: 404 });
      const episodes = matchAnimeEpisodes(await blockEpisodes(env.DB, env.TMDB_API_TOKEN, malId, block), logs);
      return NextResponse.json({ episodes }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof SourceError) {
        return NextResponse.json({ error: error.message }, { status: error.status === 404 ? 404 : 502 });
      }
      console.error("Épisodes d'anime en échec", id, error);
      return NextResponse.json({ error: "Épisodes indisponibles pour le moment." }, { status: 500 });
    }
  });
}
