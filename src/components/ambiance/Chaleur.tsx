// Ambiance « chaleur » (Amis, Profil d'un ami, Mon profil) : halos chauds, guirlande d'amis, polaroïds, prénoms écrits à la main.
import Link from "next/link";
import { avatarUrl } from "@/lib/avatar";
import { profileHref } from "@/lib/friends-shared";

/** Teinte d'un membre, toujours la même pour un pseudo donné (5 teintes, jour et nuit dans globals.css). */
export function toneOf(username: string): string {
  let h = 0;
  for (const c of username) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `var(--tone-${Math.abs(h) % 5}, currentColor)`;
}

/** Photo de profil (version `photo`) ou, à défaut, initiale du pseudo sur un fond de sa teinte : rond (listes) ou carré (polaroïd). */
export function Avatar({ username, size = 44, round = true, photo = null }: { username: string; size?: number; round?: boolean; photo?: number | null }) {
  const tone = toneOf(username);
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- petite image servie par l'app, déjà à la bonne taille
      <img
        src={avatarUrl(username, photo)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        className={`shrink-0 object-cover ${round ? "rounded-full border-2" : ""}`}
        style={{ width: size, height: size, borderColor: tone }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center font-black ${round ? "rounded-full border-2" : ""}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        color: tone,
        borderColor: tone,
        background: `color-mix(in srgb, ${tone} 26%, var(--paper-2))`,
      }}
    >
      {username.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Le pseudo écrit à la main, dans la teinte du membre, avec un lien vers son profil. */
export function Handwritten({ username, className = "text-2xl" }: { username: string; className?: string }) {
  return (
    <Link href={profileHref(username)} className={`font-hand leading-none hover:underline ${className}`} style={{ color: toneOf(username) }}>
      {username}
    </Link>
  );
}

/** Fond : deux halos (orange en haut à droite, vert en bas à gauche) qui respirent doucement. */
function Halos() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="chaleur-halo absolute -right-40 -top-56 h-[640px] w-[760px] rounded-full bg-[radial-gradient(circle,var(--glow-1),transparent_65%)] will-change-transform" />
      <div
        className="chaleur-halo absolute -left-64 top-96 h-[560px] w-[620px] rounded-full bg-[radial-gradient(circle,var(--glow-2),transparent_65%)] will-change-transform"
        style={{ animationDelay: "-4s" }}
      />
    </div>
  );
}

/** Page « chaleur » : les halos derrière, le contenu devant. */
export function ChaleurPage({ children, width = "max-w-6xl" }: { children: React.ReactNode; width?: string }) {
  return (
    <main className="relative isolate overflow-x-clip">
      <Halos />
      <div className={`mx-auto ${width} space-y-8 px-4 py-8`}>{children}</div>
    </main>
  );
}

/** Guirlande : les amis accrochés à une ficelle, en petits polaroïds qui se balancent (3 sur téléphone, 5 au plus). */
export function Garland({ people }: { people: { username: string; avatar: number | null }[] }) {
  const shown = people.slice(0, 5);
  if (shown.length === 0) return null;
  return (
    <nav aria-label="Mes amis" className="relative min-h-44 min-w-0 flex-1 basis-80">
      <svg aria-hidden="true" viewBox="0 0 460 40" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-10 w-full">
        <path d="M0 4 Q230 44 460 4" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.5" />
      </svg>
      <ul className="relative flex justify-around pt-2">
        {shown.map(({ username: name, avatar }, i) => (
          <li key={name} className={`chaleur-balance flex flex-col items-center ${i >= 3 ? "hidden sm:flex" : ""}`} style={{ animationDelay: `-${i * 1.2}s` }}>
            <span aria-hidden="true" className="w-px bg-white/40" style={{ height: 28 + (i % 2) * 16 }} />
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ background: toneOf(name) }} />
            <Link href={profileHref(name)} className="-mt-0.5 block bg-neutral-900 px-2 pb-1.5 pt-2 text-center shadow-[0_6px_16px_rgb(0_0_0/0.15)]">
              <Avatar username={name} size={72} round={false} photo={avatar} />
              <span className="mt-1 block max-w-[72px] truncate font-hand text-[22px] leading-none">{name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Petit titre de section en capitales (« QUOI DE NEUF »). */
export function Label({ children, as: Tag = "h2" }: { children: React.ReactNode; as?: "h2" | "h3" }) {
  return <Tag className="mb-3 text-[13px] font-extrabold uppercase tracking-[0.1em] text-white/60">{children}</Tag>;
}

/** Panneau semi-transparent aux coins ronds ; `highlight` le borde de terracotta (demandes reçues). */
export function Panel({ children, highlight = false, className = "" }: { children: React.ReactNode; highlight?: boolean; className?: string }) {
  return (
    <section
      className={`min-w-0 rounded-[18px] bg-neutral-900/70 p-5 ${highlight ? "border-2 border-accent/40" : "shadow-[0_1px_0_rgb(0_0_0/0.08)]"} ${className}`}
    >
      {children}
    </section>
  );
}

/** Inclinaisons des polaroïds, en alternance. */
export const TILTS = ["-1.2deg", "1deg", "0.8deg", "-0.8deg", "0.6deg", "-0.4deg"];

/** Pastille de filtre arrondie : encre pleine quand elle est choisie. */
export const warmChip = (active: boolean) =>
  `inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-bold ${active ? "bg-white text-black" : "border border-white/20 bg-neutral-900 hover:border-white/40"}`;
