// POST /api/compte/visite : la visite guidée est vue (ou passée) ; elle ne se relance plus d'elle-même.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

export async function POST() {
  const { id: userId } = await requireUser();
  await getCloudflareContext().env.DB.prepare("UPDATE users SET tour_seen = 1 WHERE id = ?").bind(userId).run();
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
