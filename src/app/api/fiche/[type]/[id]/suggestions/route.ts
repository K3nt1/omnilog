// GET /api/fiche/films/550/suggestions → { suggestions: [{ type, externalId, title, year, posterUrl, note, status }, …] }
// « Tu pourrais aussi aimer » : 5 œuvres du même type, dans l'ordre de la source, dont 2 au plus déjà dans ta bibliothèque.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { withUsage } from "@/lib/api-usage";
import { requireUser } from "@/lib/auth";
import { getLibraryStatuses } from "@/lib/entry";
import { typeFromSlug } from "@/lib/labels";
import { getSuggestions, pickSuggestions } from "@/lib/recommendations";

export async function GET(_request: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  return withUsage(env.DB, userId, "suggestions", async () => {
    const { type: slug, id } = await params;
    const type = typeFromSlug(slug);
    if (!type || !/^\d{1,12}$/.test(id)) return NextResponse.json({ error: "Œuvre invalide." }, { status: 400 });
    const list = await getSuggestions(env, type, id);
    const statuses = list.length > 0 ? await getLibraryStatuses(env.DB, userId, list) : new Map();
    const suggestions = pickSuggestions(list.map((s) => ({ ...s, status: statuses.get(`${s.type}:${s.externalId}`) ?? null })));
    return NextResponse.json({ suggestions }, { headers: { "Cache-Control": "private, no-store" } });
  });
}
