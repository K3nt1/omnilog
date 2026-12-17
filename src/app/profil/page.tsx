// « Profil » (bouton de la barre du haut) : ton profil tel que tes amis le voient.
import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { profileHref } from "@/lib/friends-shared";

export const dynamic = "force-dynamic";

export default async function MyProfile() {
  const { username } = await requirePageUser();
  // Sans pseudo (compte tout juste accepté), requirePageUser envoie déjà le choisir.
  redirect(username ? profileHref(username) : "/profil/reglages");
}
