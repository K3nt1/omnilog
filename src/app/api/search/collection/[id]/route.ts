// GET /api/search/collection/10 : films d'une collection TMDB (« Collection Pokémon »), dans l'ordre de sortie.
// POST { status: "planned" } : « Tout ajouter » — ajoute ceux qui ne sont pas encore dans ta bibliothèque.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { withUsage } from "@/lib/api-usage";
import { requireUser } from "@/lib/auth";
import { addToLibrary, findLibraryStatuses } from "@/lib/library";
import { getDetails } from "@/lib/sources";
import { SourceError } from "@/lib/sources/http";
import { getTmdbCollection } from "@/lib/sources/tmdb";
import { isLibraryStatus } from "@/lib/types";

type Params = { params: Promise<{ id: string }> };

async function load(id: string, userId: Awaited<ReturnType<typeof requireUser>>["id"]) {
  const { env } = getCloudflareContext();
  if (!/^\d{1,9}$/.test(id)) return null;
  const collection = await getTmdbCollection(env.TMDB_API_TOKEN, Number(id));
  const statuses = await findLibraryStatuses(env.DB, userId, collection.results);
  for (const r of collection.results) r.libraryStatus = statuses.get(r.key) ?? null;
  return collection;
}

const failed = (error: unknown) => {
  if (error instanceof SourceError) return NextResponse.json({ error: error.message }, { status: error.status === 404 ? 404 : 502 });
  console.error("Collection TMDB en échec", error);
  return NextResponse.json({ error: "Collection indisponible." }, { status: 500 });
};

export async function GET(_request: NextRequest, { params }: Params) {
  const { id: userId } = await requireUser();
  return withUsage(getCloudflareContext().env.DB, userId, "recherche", async () => {
    try {
      const collection = await load((await params).id, userId);
      if (!collection) return NextResponse.json({ error: "Collection invalide." }, { status: 400 });
      return NextResponse.json(collection, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      return failed(error);
    }
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
  const status = body?.status ?? "planned";
  if (!isLibraryStatus(status) || status === "played" || status === "wishlist") {
    return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
  }
  return withUsage(env.DB, userId, "ajout", async () => {
    try {
      const collection = await load((await params).id, userId);
      if (!collection) return NextResponse.json({ error: "Collection invalide." }, { status: 400 });
      const missing = collection.results.filter((r) => !r.libraryStatus).slice(0, 60);
      let added = 0;
      // Par petits groupes : TMDB tolère bien quelques requêtes en parallèle.
      for (let i = 0; i < missing.length; i += 4) {
        await Promise.all(
          missing.slice(i, i + 4).map(async (r) => {
            const details = await getDetails(env, "movie", r.externalId);
            await addToLibrary(env.DB, userId, details, status);
            r.libraryStatus = status;
            added++;
          }),
        );
      }
      return NextResponse.json({ ...collection, added });
    } catch (error) {
      return failed(error);
    }
  });
}
