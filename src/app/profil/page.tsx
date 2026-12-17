// Profil (bouton de la barre du haut) : ton profil tel que tes amis le voient, à l'adresse /profil.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileScreen } from "@/components/friends/ProfileScreen";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mon profil" };

export default async function MyProfile({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { username } = await requirePageUser();
  // Sans pseudo (compte tout juste accepté), requirePageUser envoie déjà le choisir.
  if (!username) redirect("/profil/reglages");
  return <ProfileScreen pseudo={username} searchParams={await searchParams} own />;
}
