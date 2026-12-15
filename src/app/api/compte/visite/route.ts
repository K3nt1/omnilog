// POST /api/compte/visite : la visite guidée est vue (ou passée) ; elle ne se relance plus d'elle-même.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { APP_VERSION } from "@/lib/version";

export async function POST() {
  const { id: userId } = await requireUser();
  // Nouveau compte : la visite tient lieu de nouveautés pour la version en cours (pas de popup juste après).
  await getCloudflareContext()
    .env.DB.prepare("UPDATE users SET tour_seen = 1, seen_version = COALESCE(seen_version, ?) WHERE id = ?")
    .bind(APP_VERSION, userId)
    .run();
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
