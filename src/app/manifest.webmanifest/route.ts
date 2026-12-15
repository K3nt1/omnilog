// Manifeste de l'app installable, avec l'icône choisie dans Réglages (sombre ou clair). Le navigateur le télécharge
// avec le cookie d'Access (crossOrigin="use-credentials" dans layout.tsx) : on sait de quel compte il s'agit.
// Android relit le manifeste de temps en temps et met l'icône à jour ; l'iPhone garde celle de l'installation.
import { getCurrentUser } from "@/lib/auth";
import type { AppIcon } from "@/lib/user";

export const dynamic = "force-dynamic";

function manifest(icon: AppIcon) {
  return {
    name: "Omnilog",
    short_name: "Omnilog",
    description: "Films, séries, animés, mangas, jeux et comics : watchlists, progression et rappels.",
    lang: "fr",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [
      { src: `/icons/icon-192-${icon}.png`, sizes: "192x192", type: "image/png" },
      { src: `/icons/icon-512-${icon}.png`, sizes: "512x512", type: "image/png" },
      { src: `/icons/maskable-512-${icon}.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Aujourd'hui", url: "/" },
      { name: "Bibliothèque", url: "/bibliotheque" },
      { name: "Rechercher", url: "/recherche" },
    ],
  };
}

export async function GET() {
  let icon: AppIcon = "sombre";
  try {
    icon = (await getCurrentUser())?.appIcon ?? "sombre";
  } catch {
    // Pas de compte (ou erreur) : l'icône par défaut.
  }
  return new Response(JSON.stringify(manifest(icon)), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, no-cache" },
  });
}
