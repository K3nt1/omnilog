// GET /api/push/key → { publicKey } : clé publique VAPID, pour abonner cet appareil aux notifications.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { pushConfigured } from "@/lib/push";
import { requireUser } from "@/lib/auth";

export async function GET() {
  await requireUser();
  const { env } = getCloudflareContext();
  if (!pushConfigured(env)) {
    return NextResponse.json({ error: "Notifications pas encore configurées (clés VAPID manquantes)." }, { status: 503 });
  }
  return NextResponse.json({ publicKey: env.VAPID_PUBLIC_KEY });
}
