// PATCH /api/compte/theme : { page, mode } (thème d'une page), { animations } ou { reset: true } (tout au système).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { isThemeMode, isThemePage } from "@/lib/theme";
import { resetThemes, setAnimations, setPageTheme } from "@/lib/theme-server";

export async function PATCH(request: NextRequest) {
  const { id: userId } = await requireUser();
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const { env } = getCloudflareContext();
  if (body.reset === true) {
    await resetThemes(env.DB, userId);
  } else if (typeof body.animations === "boolean") {
    await setAnimations(env.DB, userId, body.animations);
  } else if (isThemePage(body.page) && isThemeMode(body.mode)) {
    await setPageTheme(env.DB, userId, body.page, body.mode);
  } else {
    return NextResponse.json({ error: "Réglage invalide." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
