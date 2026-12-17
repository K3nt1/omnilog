// GET /api/photo/<pseudo>?v=… : la photo de profil d'un membre (réservée aux membres connectés, comme toute l'app).
// L'adresse change à chaque nouvelle photo : le navigateur peut la garder un an.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { fromBase64 } from "@/lib/avatar";
import { getMember } from "@/lib/friends";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ pseudo: string }> }) {
  await requireUser();
  const db = getCloudflareContext().env.DB;
  const member = await getMember(db, decodeURIComponent((await params).pseudo));
  const row = member ? await db.prepare("SELECT mime, data FROM avatars WHERE user_id = ?").bind(member.id).first<{ mime: string; data: string }>() : null;
  if (!row) return NextResponse.json({ error: "Pas de photo." }, { status: 404 });
  const bytes = fromBase64(row.data);
  return new Response(bytes.buffer as ArrayBuffer, {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
