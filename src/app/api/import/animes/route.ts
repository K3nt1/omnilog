// « Ranger mes animes » : GET la liste de tes séries / films TMDB reconnus comme animes ;
// POST { entryIds: [12, 34] } les déplace dans Animes (5 au plus par appel).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { withUsage } from "@/lib/api-usage";
import { requireUser } from "@/lib/auth";
import { listAnimeCandidates, moveToAnime } from "@/lib/import/ranger-animes";
import { SourceError } from "@/lib/sources/http";

const MAX_MOVES = 5;

export async function GET() {
  const { id: userId } = await requireUser();
  const candidates = await listAnimeCandidates(getCloudflareContext().env.DB, userId);
  return NextResponse.json({ candidates }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  const body = (await request.json().catch(() => null)) as { entryIds?: unknown } | null;
  const ids = Array.isArray(body?.entryIds) ? body.entryIds : null;
  if (!ids || ids.length === 0 || ids.length > MAX_MOVES || !ids.every((id) => Number.isInteger(id) && id > 0)) {
    return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  }
  return withUsage(env.DB, userId, "import", async () => {
    const results = [];
    for (const entryId of ids as number[]) {
      try {
        const moved = await moveToAnime(env, userId, entryId);
        results.push(moved ? { entryId, ok: true, title: moved.title, entries: moved.entries } : { entryId, ok: false, message: "Rien à déplacer." });
      } catch (error) {
        console.error("Ranger mes animes en échec", entryId, error);
        results.push({ entryId, ok: false, message: error instanceof SourceError ? error.message : "Erreur inattendue." });
      }
    }
    return NextResponse.json({ results });
  });
}
