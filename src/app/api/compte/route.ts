// PATCH /api/compte  { "username": "…" } : choisir ou changer son pseudo.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { setUsername } from "@/lib/account";
import { requireUser } from "@/lib/auth";

export async function PATCH(request: NextRequest) {
  const { id: userId } = await requireUser();
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }
  const { env } = getCloudflareContext();
  const result = await setUsername(env.DB, userId, body.username);
  if (result !== "ok") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
