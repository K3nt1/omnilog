// DELETE /api/petits-mots/:id : retire ton petit mot, ou un mot laissé sur ton œuvre.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { deleteNote } from "@/lib/comments";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: userId } = await requireUser();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Petit mot invalide." }, { status: 400 });
  const { env } = getCloudflareContext();
  if (!(await deleteNote(env.DB, userId, id))) return NextResponse.json({ error: "Petit mot introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
