// GET /api/search/mot-cle?q=pokémon&types=movie,tv : films et séries portant le mot-clé TMDB le plus proche
// (« Autres œuvres avec le mot-clé… », à la demande sous les résultats).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { withUsage } from "@/lib/api-usage";
import { requireUser } from "@/lib/auth";
import { findLibraryStatuses } from "@/lib/library";
import { normalizeSearch } from "@/lib/search-text";
import { SourceError } from "@/lib/sources/http";
import { searchTmdbKeyword } from "@/lib/sources/tmdb";

export async function GET(request: NextRequest) {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  return withUsage(env.DB, userId, "recherche", async () => {
    const query = (request.nextUrl.searchParams.get("q") ?? "").trim();
    const asked = (request.nextUrl.searchParams.get("types") ?? "movie,tv").split(",");
    const types = (["movie", "tv"] as const).filter((t) => asked.includes(t));
    if (query.length < 2 || query.length > 100 || types.length === 0) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
    try {
      const found = await searchTmdbKeyword(env.TMDB_API_TOKEN, query, [...types], normalizeSearch);
      if (!found) return NextResponse.json({ keyword: null, results: [] });
      const statuses = await findLibraryStatuses(env.DB, userId, found.results);
      for (const r of found.results) {
        r.libraryStatus = statuses.get(r.key) ?? null;
        delete r.matchTitles;
        delete r.animeLike;
      }
      return NextResponse.json(found, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      if (error instanceof SourceError) return NextResponse.json({ error: error.message }, { status: 502 });
      console.error("Mot-clé TMDB en échec", error);
      return NextResponse.json({ error: "Recherche par mot-clé indisponible." }, { status: 500 });
    }
  });
}
