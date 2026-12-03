import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UsernameForm } from "@/components/account/UsernameForm";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bienvenue" };

/** Première visite d'un compte accepté : choisir son pseudo, puis la page d'import. */
export default async function WelcomePage() {
  const user = await requireUser();
  if (user.username) redirect("/");
  return (
    <main className="mx-auto max-w-xl space-y-6 px-4 py-12">
      <h1 className="text-3xl font-bold">Bienvenue sur Omnilog 👋</h1>
      <p className="text-white/70">
        Ton accès est accepté. Choisis le pseudo sous lequel tes amis te verront (ton email n&apos;est jamais montré). Tu pourras le
        changer dans « Mon compte ». Ensuite, on récupère tes listes depuis les sites que tu utilisais déjà.
      </p>
      <UsernameForm current={null} next="/import?bienvenue=1" />
    </main>
  );
}
