// POST /api/compte/supprimer  { "confirm": "<ton pseudo>" } : supprime ton compte et toutes tes données.
// L'email est d'abord retiré du groupe Access des amis : sans accès, plus de compte possible.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { deleteAccount } from "@/lib/account";
import { setEmailInAccessGroup } from "@/lib/access-group";
import { requireUser } from "@/lib/auth";
import { OWNER_USER_ID } from "@/lib/user";

export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.id === OWNER_USER_ID) return NextResponse.json({ error: "Le compte de l'administrateur ne peut pas être supprimé." }, { status: 400 });
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const confirm = typeof body.confirm === "string" ? body.confirm.trim() : "";
  if (!user.username || confirm.toLowerCase() !== user.username.toLowerCase()) {
    return NextResponse.json({ error: "Écris ton pseudo pour confirmer." }, { status: 400 });
  }
  const { env } = getCloudflareContext();
  try {
    await setEmailInAccessGroup(env, user.email, false);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Suppression impossible pour l'instant (accès non retiré). Réessaie plus tard." }, { status: 502 });
  }
  await deleteAccount(env.DB, user.id);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
