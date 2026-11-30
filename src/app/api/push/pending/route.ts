// GET /api/push/pending?endpoint=… : ce que l'appareil réveillé doit afficher (appelé par le service worker).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { pendingMessages } from "@/lib/push";
import { requireUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const { id: userId } = await requireUser();
  const endpoint = request.nextUrl.searchParams.get("endpoint");
  const { env } = getCloudflareContext();
  const messages = await pendingMessages(env.DB, userId, endpoint && endpoint.length < 1000 ? endpoint : null);
  return NextResponse.json({ messages }, { headers: { "Cache-Control": "no-store" } });
}
