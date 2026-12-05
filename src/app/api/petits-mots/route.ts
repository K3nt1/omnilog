// PUT /api/petits-mots { entryId, texte } : ton petit mot sur une œuvre de la watchlist / du backlog / des envies d'un ami
// (texte vide : le retire). L'ami est prévenu.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { CommentError, setNote } from "@/lib/comments";
import { wakeDevices } from "@/lib/push";

export async function PUT(request: NextRequest) {
  const { id: userId, username } = await requireUser();
  if (!username) return NextResponse.json({ error: "Choisis d'abord ton pseudo." }, { status: 403 });
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const entryId = body.entryId;
  if (typeof entryId !== "number" || !Number.isSafeInteger(entryId) || entryId <= 0) return NextResponse.json({ error: "Œuvre invalide." }, { status: 400 });
  const { env } = getCloudflareContext();
  try {
    const { notify } = await setNote(env.DB, userId, username, entryId, body.texte);
    if (notify) await wakeDevices(env, notify).catch((error) => console.error("Réveil en échec", error));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof CommentError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
