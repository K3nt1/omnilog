// PUT /api/compte/photo : nouvelle photo de profil (corps : l'image WebP ou JPEG recadrée en 256 × 256).
// DELETE : retire la photo (l'initiale revient).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { AVATAR_MAX_BYTES, sniffAvatar, toBase64 } from "@/lib/avatar";

export async function PUT(request: NextRequest) {
  const { id: userId } = await requireUser();
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > AVATAR_MAX_BYTES) return NextResponse.json({ error: "Image trop lourde." }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > AVATAR_MAX_BYTES) return NextResponse.json({ error: "Image trop lourde ou vide." }, { status: 413 });
  const mime = sniffAvatar(bytes);
  if (!mime) return NextResponse.json({ error: "Seules les images WebP ou JPEG sont acceptées." }, { status: 415 });
  const version = Date.now();
  const db = getCloudflareContext().env.DB;
  await db.batch([
    db
      .prepare(
        `INSERT INTO avatars (user_id, mime, data) VALUES (?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .bind(userId, mime, toBase64(bytes)),
    db.prepare("UPDATE users SET avatar_version = ? WHERE id = ?").bind(version, userId),
  ]);
  return NextResponse.json({ ok: true, version });
}

export async function DELETE() {
  const { id: userId } = await requireUser();
  const db = getCloudflareContext().env.DB;
  await db.batch([
    db.prepare("DELETE FROM avatars WHERE user_id = ?").bind(userId),
    db.prepare("UPDATE users SET avatar_version = NULL WHERE id = ?").bind(userId),
  ]);
  return NextResponse.json({ ok: true });
}
