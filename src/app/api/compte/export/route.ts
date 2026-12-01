// GET /api/compte/export : toutes tes données, en un fichier JSON à télécharger.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { exportAccount } from "@/lib/account";
import { requireUser } from "@/lib/auth";

export async function GET() {
  const user = await requireUser();
  const { env } = getCloudflareContext();
  const data = await exportAccount(env.DB, user.id);
  const date = new Date().toISOString().slice(0, 10);
  const name = `omnilog-${(user.username ?? "compte").replace(/[^\p{L}\p{N}_.-]/gu, "_")}-${date}.json`;
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
