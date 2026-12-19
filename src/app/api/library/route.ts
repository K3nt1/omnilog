// POST /api/library  { "type": "movie", "externalId": "438631", "status": "planned" }
// Récupère la fiche complète auprès de la source, puis l'ajoute à ta bibliothèque (œuvre ajoutée à la main : directement).
// `routeAnime: true` (recherche) : une série ou un film TMDB qui est un anime (correspondance MAL ↔ TMDB) est ajouté
// dans Animes, sous sa première entrée MyAnimeList ; la réponse porte alors `routedTo: { type: "anime", externalId }`.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { addToLibrary } from "@/lib/library";
import { getDetails } from "@/lib/sources";
import { SourceError } from "@/lib/sources/http";
import { GAME_ONLY_STATUSES, isFicheId, isLibraryStatus, isManualId, isMediaType, SOURCE_FOR_TYPE, type MediaType } from "@/lib/types";
import { addManualWorkToLibrary } from "@/lib/manual";
import { animeMalIds } from "@/lib/anime-route";
import { requireUser } from "@/lib/auth";
import { withUsage } from "@/lib/api-usage";

export async function POST(request: NextRequest) {
  const { id: userId } = await requireUser();
  return withUsage(getCloudflareContext().env.DB, userId, "ajout", async () => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
    }

    const { type: asked, externalId: askedId, status = "planned", routeAnime = false } = (body ?? {}) as Record<string, unknown>;
    if (!isMediaType(asked)) {
      return NextResponse.json({ error: "Type de média invalide." }, { status: 400 });
    }
    if (typeof askedId !== "string" || !isFicheId(askedId)) {
      return NextResponse.json({ error: "Identifiant externe invalide." }, { status: 400 });
    }
    if (!isLibraryStatus(status) || (asked !== "game" && GAME_ONLY_STATUSES.includes(status))) {
      return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
    }
    let type: MediaType = asked;
    let externalId: string = askedId;

    const { env } = getCloudflareContext();
    // Œuvre ajoutée à la main (par toi ou un ami) : elle est déjà au catalogue, aucune source à interroger.
    if (isManualId(externalId)) {
      const added = await addManualWorkToLibrary(env.DB, userId, type, externalId, status);
      if (!added) return NextResponse.json({ error: "Œuvre introuvable." }, { status: 404 });
      return NextResponse.json({ ...added.result, title: added.title, source: "manual" }, { status: added.result.created ? 201 : 200 });
    }
    try {
      let routedTo: { type: "anime"; externalId: string } | null = null;
      if (routeAnime === true && (type === "tv" || type === "movie")) {
        const [malId] = await animeMalIds(env, type, externalId, userId);
        if (malId !== undefined) {
          type = "anime";
          externalId = String(malId);
          routedTo = { type: "anime", externalId };
        }
      }
      const details = await getDetails(env, type, externalId);
      const result = await addToLibrary(env.DB, userId, details, status);
      return NextResponse.json(
        { ...result, title: details.title, source: SOURCE_FOR_TYPE[type], routedTo },
        { status: result.created ? 201 : 200 },
      );
    } catch (error) {
      console.error("Ajout à la bibliothèque en échec", error);
      if (error instanceof SourceError) {
        return NextResponse.json({ error: error.message }, { status: error.status === 404 ? 404 : 502 });
      }
      return NextResponse.json({ error: "Erreur inattendue pendant l'ajout." }, { status: 500 });
    }
  });
}
