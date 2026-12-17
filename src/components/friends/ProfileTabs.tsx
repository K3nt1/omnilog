// Onglets de la page Profil : ton profil tel que tes amis le voient, et ses réglages (pseudo, données, session…).
import Link from "next/link";
import { profileHref } from "@/lib/friends-shared";

export function ProfileTabs({ username, active }: { username: string; active: "profil" | "reglages" }) {
  const tab = (on: boolean) => `rounded-full px-[18px] py-2 text-sm ${on ? "bg-neutral-900 font-extrabold shadow-sm" : "font-bold text-white/60 hover:text-white"}`;
  return (
    <nav aria-label="Profil" className="flex w-fit max-w-full rounded-full bg-white/[0.08] p-1">
      <Link href={profileHref(username)} aria-current={active === "profil" ? "page" : undefined} className={tab(active === "profil")}>
        Mon profil
      </Link>
      <Link href="/profil/reglages" aria-current={active === "reglages" ? "page" : undefined} className={tab(active === "reglages")}>
        Réglages du profil
      </Link>
    </nav>
  );
}
