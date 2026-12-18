// GET /api/search?q=dune&types=movie,tv,anime,manga,game
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { findLibraryStatuses } from "@/lib/library";
import { searchManualWorks } from "@/lib/manual";
import { getSettings } from "@/lib/settings";
import { searchAll } from "@/lib/sources";
import { isMediaType, MEDIA_TYPES, type MediaType } from "@/lib/types";
import { requireUser } from "@/lib/auth";
import { withUsage } from "@/lib/api-usage";

const MIN_LENGTH = 2;
const MAX_LENGTH = 200; // un lien de jeu Backloggd / IGDB collé peut être long

function parseTypes(raw: string | null): Set<MediaType> {
  if (!raw) return new Set(MEDIA_TYPES);
  const types = raw.split(",").filter(isMediaType);
  return new Set(types.length > 0 ? types : MEDIA_TYPES);
}

export async function GET(request: NextRequest) {
  const { id: userId } = await requireUser();
  return withUsage(getCloudflareContext().env.DB, userId, "recherche", async () => {
    const query = (request.nextUrl.searchParams.get("q") ?? "").trim();
    if (query.length < MIN_LENGTH) {
      return NextResponse.json({ error: `Tape au moins ${MIN_LENGTH} caractères.` }, { status: 400 });
    }
    if (query.length > MAX_LENGTH) {
      return NextResponse.json({ error: "Recherche trop longue." }, { status: 400 });
    }

    const { env } = getCloudflareContext();
    const { searchAdult } = await getSettings(env.DB, userId);
    const types = parseTypes(request.nextUrl.searchParams.get("types"));
    // « Séries » sans « Animes » : les animes (MyAnimeList) sont cherchés aussi et rangés parmi les séries.
    const seriesAnime = types.has("tv") && !types.has("anime");
    const searched = seriesAnime ? new Set<MediaType>([...types, "anime"]) : types;
    const [response, manual] = await Promise.all([searchAll(env, query, searched, searchAdult), searchManualWorks(env.DB, query, searched)]);
    if (seriesAnime) for (const r of [...response.results, ...manual]) if (r.type === "anime") r.asSeries = true;
    // Œuvres ajoutées à la main (par toi ou un ami) : en tête, elles n'existent chez aucune source.
    response.results.unshift(...manual);

    const statuses = await findLibraryStatuses(env.DB, userId, response.results);
    for (const result of response.results) {
      result.libraryStatus = statuses.get(result.key) ?? null;
    }

    return NextResponse.json(response, { headers: { "Cache-Control": "private, no-store" } });
  });
}
