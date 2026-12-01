// POST /api/admin/demandes/12  { "action": "approve" | "refuse" } : décider d'une demande d'accès (administrateur).
// Accepter : l'email est ajouté au groupe Access des amis, puis le compte est créé.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { setEmailInAccessGroup } from "@/lib/access-group";
import { requireUser } from "@/lib/auth";
import { approveSignupRequest, getPendingRequest, refuseSignupRequest } from "@/lib/signup";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user.isAdmin) return NextResponse.json({ error: "Réservé à l'administrateur." }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const { env } = getCloudflareContext();
  if (body.action === "refuse") {
    if (!(await refuseSignupRequest(env.DB, id))) return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  if (body.action !== "approve") return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  const pending = await getPendingRequest(env.DB, id);
  if (!pending) return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
  try {
    await setEmailInAccessGroup(env, pending.email, true);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Groupe Access non modifié." }, { status: 502 });
  }
  await approveSignupRequest(env.DB, pending);
  return NextResponse.json({ ok: true });
}
