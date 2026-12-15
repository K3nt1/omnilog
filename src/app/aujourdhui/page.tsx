// Aujourd'hui est maintenant la page d'accueil (« / »). L'ancienne adresse reste valable pour les liens déjà envoyés
// (notifications, favoris, app installée) : redirection permanente vers « / », paramètres compris.
import { permanentRedirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function OldToday({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(value) ? value : value !== undefined ? [value] : []) params.append(key, v);
  }
  const query = params.toString();
  permanentRedirect(query ? `/?${query}` : "/");
}
