// Ambiances des six types et de leurs fiches : un fond animé et un grand titre propres à chaque type.
// Films : salle de ciné · Séries : salon, guide TV · Animés : ruelle de nuit · Mangas : planche en trames · Comics : pop art · Jeux : arcade.
import type { MediaType } from "@/lib/types";

/** Fond de la page : faisceau du projecteur, lampe du salon, pluie fine, sol d'arcade… (rien pour mangas et comics). */
export function TypeMotif({ type }: { type: MediaType }) {
  const wrap = "pointer-events-none absolute inset-0 -z-10 overflow-hidden";
  if (type === "movie")
    return (
      <div aria-hidden="true" className={wrap}>
        <div className="cine-faisceau absolute -right-20 -top-32 h-[620px] w-[760px] bg-[radial-gradient(ellipse_at_80%_10%,var(--glow),transparent_62%)]" />
      </div>
    );
  if (type === "tv")
    return (
      <div aria-hidden="true" className={wrap}>
        <div className="cine-faisceau absolute -left-32 -top-40 h-[620px] w-[720px] bg-[radial-gradient(circle_at_30%_30%,var(--glow),transparent_60%)]" />
      </div>
    );
  if (type === "anime")
    return (
      <div aria-hidden="true" className={wrap}>
        <div className="absolute -right-16 -top-16 h-[520px] w-[640px] bg-[radial-gradient(circle_at_70%_30%,var(--glow),transparent_60%)]" />
        <div className="absolute inset-x-0 top-0 h-[460px] overflow-hidden">
          {[
            [12, 0.2],
            [34, 0.9],
            [58, 0.5],
            [77, 1.2],
            [91, 0.7],
          ].map(([x, d]) => (
            <span key={x} className="ruelle-pluie absolute top-0 h-[60px] w-px bg-accent-3/25 will-change-transform" style={{ left: `${x}%`, animationDelay: `-${d}s` }} />
          ))}
        </div>
      </div>
    );
  if (type === "game")
    return (
      <div aria-hidden="true" className={`${wrap} [perspective:400px]`}>
        <div className="absolute -inset-x-[20%] top-40 h-80 opacity-55 [mask-image:linear-gradient(180deg,transparent,#000_60%,transparent)]">
          <div className="arcade-sol absolute inset-0 origin-bottom [transform:rotateX(64deg)] bg-[linear-gradient(var(--grille)_1px,transparent_1px),linear-gradient(90deg,var(--grille)_1px,transparent_1px)] bg-[size:60px_60px]" />
        </div>
      </div>
    );
  return null;
}

/** Page d'un type ou d'une fiche : le fond de son ambiance derrière, le contenu devant. */
export function TypeBackdrop({ type, children, className = "" }: { type: MediaType; children: React.ReactNode; className?: string }) {
  return (
    <main className="relative isolate overflow-x-clip">
      <TypeMotif type={type} />
      <div className={className}>{children}</div>
    </main>
  );
}

/** Le grand titre d'une page de type, mis en scène selon l'ambiance. `line` : phrase sous le titre. */
export function TypeTitle({ type, label, line }: { type: MediaType; label: string; line?: React.ReactNode }) {
  const sentence = line ? <p className="mt-4 max-w-lg text-[17px] leading-normal text-white/75">{line}</p> : null;
  switch (type) {
    case "movie":
      return (
        <div className="monter">
          <div className="inline-flex flex-col gap-2.5 rounded-lg border border-accent/55 px-6 py-3.5">
            <div aria-hidden="true" className="flex justify-between gap-1.5">
              {Array.from({ length: 14 }, (_, i) => (
                <span key={i} className="cine-ampoule h-[5px] w-[5px] rounded-full bg-accent" style={{ animationDelay: `-${(i * 0.35).toFixed(2)}s` }} />
              ))}
            </div>
            <h1 className="font-hero text-5xl leading-none text-accent-2 sm:text-6xl">{label}</h1>
          </div>
          {sentence}
        </div>
      );
    case "tv":
      return (
        <div className="monter">
          <h1 className="font-hero text-6xl leading-none text-accent sm:text-7xl">{label}</h1>
          {sentence}
        </div>
      );
    case "anime":
      return (
        <div className="monter">
          <h1 className="ruelle-neon titre-neon font-hero text-6xl leading-none sm:text-7xl">{label}</h1>
          {sentence}
        </div>
      );
    case "manga":
      return (
        <div className="monter relative overflow-hidden border-[3px] border-white bg-neutral-900 px-7 py-8">
          <div
            aria-hidden="true"
            className="planche-lignes absolute left-1/2 top-1/2 -ml-[700px] -mt-[700px] h-[1400px] w-[1400px] opacity-[0.12] [background:repeating-conic-gradient(var(--ink)_0deg_0.8deg,transparent_0.8deg_9deg)]"
          />
          <h1 className="planche-encre relative font-hero text-6xl font-extrabold leading-none sm:text-7xl">{label}</h1>
          {line && <p className="relative mt-3 inline-block bg-white px-3 py-1 text-sm font-semibold text-black">{line}</p>}
        </div>
      );
    case "comic":
      return (
        <div className="monter relative overflow-hidden border-[3px] border-[#141414] bg-[#2d6cdf] bg-[radial-gradient(rgb(255_255_255/0.18)_2px,transparent_2.4px)] bg-[size:14px_14px] p-7 text-[#fff] shadow-[6px_6px_0_var(--trait)]">
          <p className="inline-block border-2 border-[#141414] bg-[#ffd84a] px-2.5 py-1 text-[13px] font-extrabold uppercase text-[#141414]">Pendant ce temps, dans ta pile…</p>
          <h1 className="titre-pop mt-3.5 font-hero text-7xl uppercase leading-[0.9] tracking-[0.03em] sm:text-8xl">{label}</h1>
          {line && (
            <p className="pop-bulle mt-4 inline-block rounded-[22px] border-[3px] border-[#141414] bg-[#fff] px-4 py-2.5 text-[15px] font-semibold text-[#141414]">{line}</p>
          )}
        </div>
      );
    case "game":
      return (
        <div className="monter">
          <h1 className="titre-arcade font-hero text-4xl uppercase leading-tight sm:text-5xl">{label}</h1>
          <p aria-hidden="true" className="arcade-clignote mt-4 font-hero text-xs text-accent-3">
            PRESS START
          </p>
          {sentence}
        </div>
      );
  }
}
