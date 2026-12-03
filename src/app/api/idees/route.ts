// POST /api/idees  { "kind": "idea" | "problem", "title": "…", "message": "…" } : envoyer une idée ou une réclamation.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { createFeedback, parseFeedback } from "@/lib/feedback";
import { wakeDevices } from "@/lib/push";
import { asUserId } from "@/lib/user";

export async function POST(request: NextRequest) {
  const { id: userId } = await requireUser();
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const input = parseFeedback(body);
  if (typeof input === "string") return NextResponse.json({ error: input }, { status: 400 });
  const { env } = getCloudflareContext();
  const admins = await createFeedback(env.DB, userId, input);
  if (typeof admins === "string") return NextResponse.json({ error: admins }, { status: 429 });
  // L'administrateur est prévenu tout de suite (sans attendre la tâche programmée) ; un échec n'empêche pas l'envoi.
  for (const admin of admins) await wakeDevices(env, asUserId(admin)).catch((error) => console.error("Réveil en échec", error));
  return NextResponse.json({ ok: true }, { status: 201 });
}
