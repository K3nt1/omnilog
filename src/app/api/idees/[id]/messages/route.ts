// POST /api/idees/12/messages  { "body": "…" } : réponse dans le fil d'un envoi, par son auteur ou par l'administrateur.
// L'autre côté est prévenu tout de suite (notification).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { addFeedbackMessage } from "@/lib/feedback";
import { wakeDevices } from "@/lib/push";
import { asUserId } from "@/lib/user";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Envoi invalide." }, { status: 400 });
  const body = (await request.json().catch(() => null)) as { body?: unknown } | null;
  const { env } = getCloudflareContext();
  const result = await addFeedbackMessage(env.DB, user, id, body?.body);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  for (const to of result.notify) await wakeDevices(env, asUserId(to)).catch((error) => console.error("Réveil en échec", error));
  return NextResponse.json({ ok: true }, { status: 201 });
}
