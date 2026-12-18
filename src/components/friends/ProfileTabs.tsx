// Onglets de la page Profil : ton profil tel que tes amis le voient, et ses réglages (pseudo, données, session…).
import Link from "next/link";

/** `badge` : réponses non lues dans Idées (et, pour un administrateur, idées à traiter), en pastille sur « Réglages du profil ». */
export function ProfileTabs({ active, badge = 0 }: { active: "profil" | "reglages"; badge?: number }) {
  const tab = (on: boolean) => `rounded-full px-[18px] py-2 text-sm ${on ? "bg-neutral-900 font-extrabold shadow-sm" : "font-bold text-white/60 hover:text-white"}`;
  return (
    <nav aria-label="Profil" className="flex w-fit max-w-full rounded-full bg-white/[0.08] p-1">
      <Link href="/profil" aria-current={active === "profil" ? "page" : undefined} className={tab(active === "profil")}>
        Mon profil
      </Link>
      <Link href="/profil/reglages" aria-current={active === "reglages" ? "page" : undefined} className={tab(active === "reglages")}>
        Réglages du profil
        {badge > 0 && (
          <span className="ml-1.5 rounded-full bg-sky-400 px-1.5 text-xs font-bold text-black" aria-label={`${badge} nouveauté(s) dans Idées`}>
            {badge}
          </span>
        )}
      </Link>
    </nav>
  );
}
