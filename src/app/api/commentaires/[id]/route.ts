// DELETE /api/commentaires/:id : supprime ton commentaire, ou un commentaire sous ta critique.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { deleteComment } from "@/lib/comments";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: userId } = await requireUser();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Commentaire invalide." }, { status: 400 });
  const { env } = getCloudflareContext();
  if (!(await deleteComment(env.DB, userId, id))) return NextResponse.json({ error: "Commentaire introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
