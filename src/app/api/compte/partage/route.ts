// PATCH /api/compte/partage  { "library": false, … } : ce que tes amis voient.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { setPrivacy } from "@/lib/friends";
import { cleanPrivacy } from "@/lib/friends-shared";

export async function PATCH(request: NextRequest) {
  const { id: userId } = await requireUser();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const patch = cleanPrivacy(body);
  if (!patch) return NextResponse.json({ error: "Réglage invalide." }, { status: 400 });
  const { env } = getCloudflareContext();
  return NextResponse.json({ privacy: await setPrivacy(env.DB, userId, patch) }, { headers: { "Cache-Control": "no-store" } });
}
