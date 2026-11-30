// PATCH /api/manuel/game/m123456789012  { "title": "…", "release": "1996", … }
// Modifie une œuvre ajoutée à la main (seulement par le compte qui l'a ajoutée, ou l'administrateur).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { typeFromSlug } from "@/lib/labels";
import { parseManualInput, updateManualWork } from "@/lib/manual";
import { isManualId } from "@/lib/types";
import { requireUser } from "@/lib/auth";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ type: string; id: string }> }) {
  const user = await requireUser();
  const { type: slug, id } = await params;
  const type = typeFromSlug(slug);
  if (!type || !isManualId(id)) return NextResponse.json({ error: "Œuvre invalide." }, { status: 400 });
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const input = parseManualInput(body, type);
  if (typeof input === "string") return NextResponse.json({ error: input }, { status: 400 });
  const { env } = getCloudflareContext();
  const result = await updateManualWork(env.DB, user, id, input);
  if (result === "not_found") return NextResponse.json({ error: "Œuvre introuvable." }, { status: 404 });
  if (result === "forbidden") return NextResponse.json({ error: "Seul le compte qui a ajouté cette œuvre peut modifier sa fiche." }, { status: 403 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
