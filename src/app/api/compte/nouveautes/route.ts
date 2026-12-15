// POST /api/compte/nouveautes : les nouveautés de la version en ligne sont vues ; la popup ne revient qu'à la prochaine.
// La version vient du serveur (celle déployée), jamais du navigateur.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { APP_VERSION } from "@/lib/version";

export async function POST() {
  const { id: userId } = await requireUser();
  await getCloudflareContext().env.DB.prepare("UPDATE users SET seen_version = ? WHERE id = ?").bind(APP_VERSION, userId).run();
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
