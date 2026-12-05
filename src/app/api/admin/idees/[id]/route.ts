// PATCH /api/admin/idees/12  { "status": "seen" | "done" | "declined" | "new", "reply"?: "…" | null } : suivi d'un envoi (administrateur).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { isFeedbackStatus, updateFeedback } from "@/lib/feedback";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user.isAdmin) return NextResponse.json({ error: "Réservé à l'administrateur." }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Envoi invalide." }, { status: 400 });
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  if (!isFeedbackStatus(body.status)) return NextResponse.json({ error: "État invalide." }, { status: 400 });
  if (body.reply !== undefined && body.reply !== null && typeof body.reply !== "string") {
    return NextResponse.json({ error: "Réponse invalide." }, { status: 400 });
  }
  const { env } = getCloudflareContext();
  if (!(await updateFeedback(env.DB, id, body.status, body.reply as string | null | undefined))) {
    return NextResponse.json({ error: "Envoi introuvable." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
