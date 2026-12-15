// PATCH /api/compte/icone : { icon: "sombre" | "clair" }, la couleur de l'icône de l'app et de l'onglet.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { APP_ICONS, type AppIcon } from "@/lib/user";

export async function PATCH(request: NextRequest) {
  const { id: userId } = await requireUser();
  let body: { icon?: unknown };
  try {
    body = ((await request.json()) ?? {}) as { icon?: unknown };
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  if (!APP_ICONS.includes(body.icon as AppIcon)) return NextResponse.json({ error: "Icône inconnue." }, { status: 400 });
  await getCloudflareContext().env.DB.prepare("UPDATE users SET app_icon = ? WHERE id = ?").bind(body.icon, userId).run();
  return NextResponse.json({ ok: true });
}
