// GET  /api/commentaires?cible=l12           → { comments } : commentaires d'une critique (l = journal, s = saison).
// POST /api/commentaires { cible, texte }     → { comment } : commente (toi ou un ami de l'auteur) ; l'auteur est prévenu.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { addComment, CommentError, listComments, parseTarget } from "@/lib/comments";
import { wakeDevices } from "@/lib/push";

const noStore = { "Cache-Control": "no-store" };

const fail = (e: unknown) => {
  if (e instanceof CommentError) return NextResponse.json({ error: e.message }, { status: e.status, headers: noStore });
  throw e;
};

export async function GET(request: NextRequest) {
  const { id: userId } = await requireUser();
  const target = parseTarget(request.nextUrl.searchParams.get("cible"));
  if (!target) return NextResponse.json({ error: "Critique invalide." }, { status: 400 });
  const { env } = getCloudflareContext();
  try {
    return NextResponse.json({ comments: await listComments(env.DB, userId, target) }, { headers: noStore });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: NextRequest) {
  const { id: userId, username } = await requireUser();
  if (!username) return NextResponse.json({ error: "Choisis d'abord ton pseudo." }, { status: 403 });
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const target = parseTarget(body.cible);
  if (!target) return NextResponse.json({ error: "Critique invalide." }, { status: 400 });
  const { env } = getCloudflareContext();
  try {
    const { comment, notify } = await addComment(env.DB, userId, username, target, body.texte);
    await Promise.all(notify.map((id) => wakeDevices(env, id).catch((error) => console.error("Réveil en échec", error))));
    return NextResponse.json({ comment }, { status: 201, headers: noStore });
  } catch (e) {
    return fail(e);
  }
}
