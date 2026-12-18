// POST /api/library/12/rematch  { "externalId": "603", "type"?: "movie" }
// « Ce n'est pas la bonne œuvre » : l'entrée passe sur une autre œuvre, du même type ou d'un autre (« Changer de type »),
// avec tout son suivi. GET …/rematch?type=movie : œuvres proposées d'office dans ce type (correspondance MAL ↔ TMDB).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { RematchError, rematchEntry, typeSuggestions } from "@/lib/fiche-actions";
import { getDetails } from "@/lib/sources";
import { isMediaType, resultKey, type SearchResult } from "@/lib/types";
import { ficheHref } from "@/lib/labels";
import { SourceError } from "@/lib/sources/http";
import { requireUser } from "@/lib/auth";
import { withUsage } from "@/lib/api-usage";

export async function POST(request: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
  const { id: userId } = await requireUser();
  return withUsage(getCloudflareContext().env.DB, userId, "correction", async () => {
    const entryId = Number((await params).entryId);
    if (!Number.isInteger(entryId) || entryId <= 0) return NextResponse.json({ error: "Entrée invalide." }, { status: 400 });
    let body: { externalId?: unknown; type?: unknown };
    try {
      body = ((await request.json()) ?? {}) as { externalId?: unknown; type?: unknown };
    } catch {
      return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
    }
    if (typeof body.externalId !== "string" || !/^\d{1,12}$/.test(body.externalId)) {
      return NextResponse.json({ error: "Œuvre invalide." }, { status: 400 });
    }
    if (body.type !== undefined && !isMediaType(body.type)) return NextResponse.json({ error: "Type invalide." }, { status: 400 });
    const { env } = getCloudflareContext();
    try {
      const moved = await rematchEntry(env, userId, entryId, body.externalId, body.type);
      return NextResponse.json({ href: ficheHref(moved.type, moved.externalId) }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof RematchError) return NextResponse.json({ error: error.message }, { status: 409 });
      const message = error instanceof SourceError ? error.message : "Changement impossible pour l'instant.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
  });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  const entryId = Number((await params).entryId);
  const type = request.nextUrl.searchParams.get("type");
  if (!Number.isInteger(entryId) || entryId <= 0 || !isMediaType(type)) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  const entry = await env.DB.prepare(
    "SELECT l.media_type, m.external_id FROM library_entries l JOIN media m ON m.id = l.media_id WHERE l.id = ? AND l.user_id = ?",
  )
    .bind(entryId, userId)
    .first<{ media_type: string; external_id: string | null }>();
  if (!entry || !isMediaType(entry.media_type)) return NextResponse.json({ error: "Œuvre absente de ta bibliothèque." }, { status: 404 });
  const ids = (await typeSuggestions(env.DB, { type: entry.media_type, externalId: entry.external_id }, type)).slice(0, 3);
  const found = await Promise.allSettled(ids.map((id) => getDetails(env, type, id)));
  const results: SearchResult[] = found.flatMap((r) =>
    r.status === "fulfilled"
      ? [
          {
            key: resultKey(type, r.value.source, r.value.externalId),
            type,
            source: r.value.source,
            externalId: r.value.externalId,
            title: r.value.title,
            originalTitle: r.value.originalTitle,
            year: r.value.releaseDate ? Number(r.value.releaseDate.slice(0, 4)) : null,
            posterUrl: r.value.posterUrl,
            libraryStatus: null,
            genres: [],
          },
        ]
      : [],
  );
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
