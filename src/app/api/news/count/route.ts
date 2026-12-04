// GET /api/news/count → { count, friends } : nouveautés pas encore vues et demandes d'amis reçues (pastilles du menu).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { pendingRequestCount } from "@/lib/friends";
import { countUnseenNews } from "@/lib/news";
import { requireUser } from "@/lib/auth";

export async function GET() {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  const [count, friends] = await Promise.all([countUnseenNews(env.DB, userId), pendingRequestCount(env.DB, userId)]);
  return NextResponse.json({ count, friends }, { headers: { "Cache-Control": "no-store" } });
}
