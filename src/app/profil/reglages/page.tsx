import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { PhotoForm } from "@/components/account/PhotoForm";
import { UsernameForm } from "@/components/account/UsernameForm";
import { SectionCard } from "@/components/SectionCard";
import { ChaleurPage } from "@/components/ambiance/Chaleur";
import { ProfileTabs } from "@/components/friends/ProfileTabs";
import { requirePageUser } from "@/lib/auth";
import { feedbackBadges } from "@/lib/feedback";
import { OWNER_USER_ID } from "@/lib/user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Réglages du profil" };

/** Profil → Réglages du profil : pseudo, données, idées, session, suppression ; Administration pour les admins. */
export default async function AccountPage() {
  const user = await requirePageUser();
  const badges = await feedbackBadges(getCloudflareContext().env.DB, user).catch(() => ({ mine: 0, admin: 0 }));
  return (
    <ChaleurPage width="max-w-5xl">
      <div className="monter space-y-4 pt-2">
        <h1 className="font-display text-5xl font-black leading-none sm:text-6xl">Profil</h1>
        {user.username && <ProfileTabs active="reglages" badge={badges.mine + badges.admin} />}
        <p className="text-white/70">Ton pseudo, ta photo, tes données, et la porte de sortie si un jour tu veux partir.</p>
      </div>
      <div className="monter grid grid-cols-1 items-start gap-4 lg:grid-cols-2" style={{ animationDelay: "0.1s" }}>
      <SectionCard title="Pseudo">
        <UsernameForm current={user.username} />
        <p className="text-xs text-white/50">Connecté avec {user.email} (visible de toi seul).</p>
      </SectionCard>
      {user.username && (
        <SectionCard title="Photo de profil">
          <PhotoForm username={user.username} photo={user.avatarVersion} />
        </SectionCard>
      )}
      <SectionCard title="Mes données">
        <p className="text-sm text-white/70">Toute ta bibliothèque, ton journal, tes critiques, tes rappels et tes réglages, dans un fichier JSON.</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- téléchargement d'un fichier, pas une page */}
        <a href="/api/compte/export" className="inline-block rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:border-white/45">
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
        <Link href="/idees" className="inline-block rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:border-white/45">
          💬 Idées et réclamations
          {badges.mine > 0 && <span className="ml-2 rounded-full bg-sky-400 px-1.5 text-xs font-bold text-black">{badges.mine}</span>}
        </Link>
      </SectionCard>
      {user.isAdmin && (
        <SectionCard title="Administration">
          <Link href="/admin" className="inline-block rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:border-white/45">
            🛠 Demandes d&apos;accès et comptes
            {badges.admin > 0 && <span className="ml-2 rounded-full bg-sky-400 px-1.5 text-xs font-bold text-black">{badges.admin}</span>}
          </Link>
        </SectionCard>
      )}
      <SectionCard title="Session">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- déconnexion Cloudflare Access, hors de Next.js */}
        <a href="/cdn-cgi/access/logout" className="inline-block rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:border-white/45">
          Se déconnecter
        </a>
      </SectionCard>
      {user.id !== OWNER_USER_ID && user.username && (
        <SectionCard title="Supprimer mon compte" tone="danger">
          <DeleteAccount username={user.username} />
        </SectionCard>
      )}
      </div>
    </ChaleurPage>
  );
}
