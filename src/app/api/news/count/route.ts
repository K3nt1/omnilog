// GET /api/news/count → { count, friends, idees, admin } : nouveautés pas encore vues, demandes d'amis reçues,
// réponses non lues à tes idées, idées à traiter (administrateur) : pastilles du menu.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { pendingRequestCount } from "@/lib/friends";
import { countUnseenNews } from "@/lib/news";
import { requireUser } from "@/lib/auth";
import { feedbackBadges } from "@/lib/feedback";

export async function GET() {
  const user = await requireUser();
  const userId = user.id;
  const { env } = getCloudflareContext();
  const [count, friends, idees] = await Promise.all([
    countUnseenNews(env.DB, userId),
    pendingRequestCount(env.DB, userId),
    feedbackBadges(env.DB, user).catch(() => ({ mine: 0, admin: 0 })),
  ]);
  return NextResponse.json({ count, friends, idees: idees.mine, admin: idees.admin }, { headers: { "Cache-Control": "no-store" } });
}
