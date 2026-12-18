// Qui fait la requête ? Le jeton Cloudflare Access (vérifié, voir access-jwt.ts) donne un email, qui désigne un compte.
// Ton email (secret OWNER_EMAIL) désigne toujours le compte 1, l'administrateur.
import { DEFAULT_APPEARANCE } from "./theme";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { userFromToken } from "./accounts";
import { OWNER_USER_ID, type CurrentUser } from "./user";

export class AuthError extends Error {
  constructor(message = "Non connecté.") {
    super(message);
    this.name = "AuthError";
  }
}

/** Compte de la requête en cours (une seule vérification par requête, même appelé plusieurs fois). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Les en-têtes d'abord : ils rendent la page dynamique (jamais générée à l'avance, sans requête).
  const token = (await headers()).get("cf-access-jwt-assertion") ?? (await cookies()).get("CF_Authorization")?.value;
  const { env } = getCloudflareContext();
  if (!token && process.env.NODE_ENV === "development") {
    // « next dev » en local, sans Access devant : ton compte.
    return { id: OWNER_USER_ID, email: "dev@localhost", username: "dev", isAdmin: true, appearance: DEFAULT_APPEARANCE, tourSeen: true, seenVersion: null, appIcon: "sombre", avatarVersion: null };
  }
  return userFromToken(env, token);
});

/** Compte de la requête, ou erreur (page d'erreur / réponse 500 : Access aurait dû bloquer la requête avant). */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError();
  return user;
}

/** Pages : compte de la requête ; sans pseudo encore (compte tout juste accepté), la page « Choisis ton pseudo » d'abord. */
export async function requirePageUser(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.username) redirect("/bienvenue");
  return user;
}

/** Administration : réservée aux administrateurs (les autres voient « page introuvable »). */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isAdmin) notFound();
  return user;
}
