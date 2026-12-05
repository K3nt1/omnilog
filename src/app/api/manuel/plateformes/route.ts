// GET /api/manuel/plateformes → { platforms: ["PC", "PS5", "Switch", …] }
// Plateformes des jeux de ta bibliothèque (celles du filtre), pour un jeu ajouté à la main.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { getGamePlatforms } from "@/lib/browse";
import { requireUser } from "@/lib/auth";

export async function GET() {
  const { id: userId } = await requireUser();
  const { env } = getCloudflareContext();
  return NextResponse.json({ platforms: await getGamePlatforms(env.DB, userId) }, { headers: { "Cache-Control": "private, no-store" } });
}
