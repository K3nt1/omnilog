// POST /api/amis/Léa  { "action": "request" | "accept" | "remove" } : demander en ami, accepter, ou défaire
// (refuser, annuler sa demande, retirer un ami). Le compte concerné est prévenu (notification) d'une demande ou d'un accord.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { changeFriendship, getMember, type FriendAction } from "@/lib/friends";
import { wakeDevices } from "@/lib/push";

const ACTIONS: FriendAction[] = ["request", "accept", "remove"];

export async function POST(request: NextRequest, { params }: { params: Promise<{ pseudo: string }> }) {
  const { id: userId, username } = await requireUser();
  if (!username) return NextResponse.json({ error: "Choisis d'abord ton pseudo." }, { status: 403 });
  const raw = (await params).pseudo;
  let pseudo = raw;
  try {
    pseudo = decodeURIComponent(raw);
  } catch {
    // Déjà décodé.
  }
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const action = body.action as FriendAction;
  if (!ACTIONS.includes(action)) return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  const { env } = getCloudflareContext();
  const other = await getMember(env.DB, pseudo);
  if (!other) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
  if (other.id === userId) return NextResponse.json({ error: "C'est toi !" }, { status: 400 });
  const result = await changeFriendship(env.DB, userId, other.id, action);
  if (result.notify) await wakeDevices(env, result.notify).catch((error) => console.error("Réveil en échec", error));
  return NextResponse.json({ relation: result.relation }, { headers: { "Cache-Control": "no-store" } });
}
