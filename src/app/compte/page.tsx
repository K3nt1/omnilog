import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { UsernameForm } from "@/components/account/UsernameForm";
import { SectionCard } from "@/components/SectionCard";
import { requirePageUser } from "@/lib/auth";
import { OWNER_USER_ID } from "@/lib/user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mon compte" };

/** Mon compte : pseudo, export des données, suppression ; lien vers l'administration. */
export default async function AccountPage() {
  const user = await requirePageUser();
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold">Mon compte</h1>
      <SectionCard title="Pseudo">
        <UsernameForm current={user.username} />
        <p className="text-xs text-white/50">Connecté avec {user.email} (visible de toi seul).</p>
      </SectionCard>
      <SectionCard title="Mes données">
        <p className="text-sm text-white/70">Toute ta bibliothèque, ton journal, tes critiques, tes rappels et tes réglages, dans un fichier JSON.</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- téléchargement d'un fichier, pas une page */}
        <a href="/api/compte/export" className="inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
          ⬇ Exporter mes données
        </a>
        <p className="text-xs text-white/50">
          Ce qu&apos;Omnilog garde et pourquoi :{" "}
          <Link href="/confidentialite" className="text-sky-300 hover:underline">
            Confidentialité
          </Link>
          .
        </p>
      </SectionCard>
      <SectionCard title="Une idée, un souci ?">
        <Link href="/idees" className="inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
          💬 Idées et réclamations
        </Link>
      </SectionCard>
      {user.isAdmin && (
        <SectionCard title="Administration">
          <Link href="/admin" className="inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
            🛠 Demandes d&apos;accès et comptes
          </Link>
        </SectionCard>
      )}
      <SectionCard title="Session">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- déconnexion Cloudflare Access, hors de Next.js */}
        <a href="/cdn-cgi/access/logout" className="inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
          Se déconnecter
        </a>
      </SectionCard>
      {user.id !== OWNER_USER_ID && user.username && (
        <SectionCard title="Supprimer mon compte">
          <DeleteAccount username={user.username} />
        </SectionCard>
      )}
    </main>
  );
}
