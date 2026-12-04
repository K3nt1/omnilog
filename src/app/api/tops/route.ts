// GET /api/tops?type=movie&q=dune : tes œuvres de ce type, pour choisir ton top 3.
// PUT /api/tops  { "type": "movie", "entryIds": [12, 7, 30] } : ton top 3 de ce type, dans l'ordre (moins de 3 : permis).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { searchOwnEntries, setTop } from "@/lib/friends";
import { isMediaType } from "@/lib/types";

export async function GET(request: NextRequest) {
  const { id: userId } = await requireUser();
  const type = request.nextUrl.searchParams.get("type");
  if (!isMediaType(type)) return NextResponse.json({ error: "Type invalide." }, { status: 400 });
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  const { env } = getCloudflareContext();
  return NextResponse.json({ cards: await searchOwnEntries(env.DB, userId, type, q) }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest) {
  const { id: userId } = await requireUser();
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const { type, entryIds } = body;
  if (!isMediaType(type)) return NextResponse.json({ error: "Type invalide." }, { status: 400 });
  if (!Array.isArray(entryIds) || entryIds.length > 3 || !entryIds.every((id) => Number.isInteger(id) && id > 0)) {
    return NextResponse.json({ error: "Trois œuvres au plus." }, { status: 400 });
  }
  const { env } = getCloudflareContext();
  if (!(await setTop(env.DB, userId, type, entryIds as number[]))) {
    return NextResponse.json({ error: "Œuvres invalides (hors de ta bibliothèque, ou deux fois la même)." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
