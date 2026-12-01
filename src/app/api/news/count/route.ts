// GET /api/news/count → { count } : nouveautés pas encore vues (pastille du menu).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { countUnseenNews } from "@/lib/news";
import { requireUser } from "@/lib/auth";

export async function GET() {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  return NextResponse.json({ count: await countUnseenNews(env.DB, userId) }, { headers: { "Cache-Control": "no-store" } });
}
