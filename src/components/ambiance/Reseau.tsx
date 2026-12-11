// Style « réseau » des pages communes (Réglages, Importer, Mon compte, Idées, Admin…) : décor et titre de page.

/** Nœuds du réseau : 12 points en travers de la page, liés à leurs voisins. */
const NODES: [number, number][] = [
  [52, 210], [148, 96], [262, 300], [371, 150], [470, 250], [598, 88], [690, 320], [812, 170], [905, 260], [1030, 110], [1118, 300], [1240, 190],
];
const LINKS: [number, number][] = [
  [0, 1], [1, 2], [1, 3], [2, 3], [3, 4], [4, 5], [4, 6], [5, 7], [6, 7], [7, 8], [8, 9], [8, 10], [9, 11], [10, 11],
];
const SIGNAL = `M${NODES.slice(2, 9).map(([x, y]) => `${x} ${y}`).join(" L")}`;

/**
 * Réseau animé en haut de page : il dérive doucement, deux nœuds respirent, un signal parcourt le chemin.
 * Couleur de l'encre du thème (clair ou sombre) ; il s'efface vers le fond pour laisser le contenu lisible.
 * Chaque partie qui bouge est un calque à part, déplacé d'un bloc (transform) : le navigateur n'a rien à redessiner.
 */
export function ReseauBackground() {
  const svg = "absolute inset-0 h-full w-full will-change-transform";
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] overflow-hidden text-white">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_85%_20%,color-mix(in_srgb,currentColor_10%,transparent),transparent_60%)]" />
      <svg viewBox="0 0 1280 420" preserveAspectRatio="xMidYMid slice" className={`reseau-a ${svg}`}>
        <g stroke="currentColor" strokeOpacity=".22" strokeWidth="1.4" fill="currentColor" fillOpacity=".5">
          {LINKS.map(([a, b]) => (
            <line key={`${a}-${b}`} x1={NODES[a][0]} y1={NODES[a][1]} x2={NODES[b][0]} y2={NODES[b][1]} />
          ))}
          {NODES.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 6 : 4} />
          ))}
        </g>
      </svg>
      <svg viewBox="0 0 1280 420" preserveAspectRatio="xMidYMid slice" className={`reseau-a ${svg}`}>
        <path className="reseau-signal" d={SIGNAL} stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
      <svg viewBox="0 0 1280 420" preserveAspectRatio="xMidYMid slice" className={`reseau-b ${svg}`}>
        <g fill="currentColor">
          <circle className="reseau-pouls" cx={NODES[3][0]} cy={NODES[3][1]} r="12" fillOpacity=".18" />
          <circle className="reseau-pouls" style={{ animationDelay: "-2s" }} cx={NODES[9][0]} cy={NODES[9][1]} r="10" fillOpacity=".18" />
        </g>
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-[var(--paper)]" />
    </div>
  );
}

/** Titre d'une page commune : petite ligne au-dessus, grand titre, phrase d'introduction. */
export function PageHero({ kicker, title, children }: { kicker?: React.ReactNode; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="monter pb-8 pt-6 sm:pt-10">
      {kicker && <p className="mb-2.5 text-sm uppercase tracking-[0.12em] text-white/60">{kicker}</p>}
      <h1 className="font-display text-4xl font-bold leading-none sm:text-5xl">{title}</h1>
      {children && <div className="mt-3.5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-[17px]">{children}</div>}
    </header>
  );
}

/** Mise en page d'une page commune : le réseau derrière, le contenu par-dessus. */
export function ReseauPage({ children, width = "max-w-5xl" }: { children: React.ReactNode; width?: string }) {
  return (
    <main className="relative isolate overflow-x-clip">
      <ReseauBackground />
      <div className={`mx-auto ${width} px-4 pb-14`}>{children}</div>
    </main>
  );
}
