// PUT /api/library/42/masquer  { "hidden": true } : œuvre visible de toi seul (masquée à tes amis), ou de nouveau partagée.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { setHidden } from "@/lib/friends";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
  const { id: userId } = await requireUser();
  const entryId = Number((await params).entryId);
  if (!Number.isInteger(entryId) || entryId <= 0) return NextResponse.json({ error: "Entrée invalide." }, { status: 400 });
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  if (typeof body.hidden !== "boolean") return NextResponse.json({ error: "« hidden » attendu (vrai ou faux)." }, { status: 400 });
  const { env } = getCloudflareContext();
  if (!(await setHidden(env.DB, userId, entryId, body.hidden))) return NextResponse.json({ error: "Entrée introuvable." }, { status: 404 });
  return NextResponse.json({ hidden: body.hidden });
}
