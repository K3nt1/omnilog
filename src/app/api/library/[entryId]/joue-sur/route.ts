// PUT /api/library/12/joue-sur  { "platforms": ["Switch", { "platform": "PS2", "emulated": true, "device": "PC", "emulator": "PCSX2" }] }
// « Joué sur » d'un jeu (remplace la liste).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { parsePlayedOn, setPlayedOn } from "@/lib/played-on";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
  const { id: userId } = await requireUser();
  const entryId = Number((await params).entryId);
  if (!Number.isInteger(entryId) || entryId <= 0) return NextResponse.json({ error: "Entrée invalide." }, { status: 400 });
  const body = (await request.json().catch(() => null)) as { platforms?: unknown } | null;
  const platforms = parsePlayedOn(body?.platforms);
  if (!platforms) return NextResponse.json({ error: "Plateformes invalides (20 au plus, noms de 60 caractères au plus)." }, { status: 400 });
  const ok = await setPlayedOn(getCloudflareContext().env.DB, userId, entryId, platforms);
  if (!ok) return NextResponse.json({ error: "Jeu absent de ta bibliothèque." }, { status: 404 });
  return NextResponse.json({ platforms }, { headers: { "Cache-Control": "no-store" } });
}
