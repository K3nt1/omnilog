// Ambiance « réveillon » (Bilan) : trois bouquets de feux d'artifice et des confettis qui tombent, derrière la page.

const BOUQUETS: [number, number, number, string, number][] = [
  [1040, 120, 80, "var(--accent)", 0],
  [860, 60, 50, "var(--accent-2)", -1.4],
  [1180, 250, 56, "var(--accent-3)", -2.5],
];
const CONFETTIS: [number, string, number][] = [
  [8, "var(--accent)", 1],
  [23, "var(--accent-2)", 4],
  [41, "var(--accent-3)", 6.5],
  [57, "var(--accent)", 2.5],
  [72, "var(--accent-2)", 7.5],
  [88, "var(--accent-3)", 5],
];

function Bouquet({ cx, cy, r, color, delay }: { cx: number; cy: number; r: number; color: string; delay: number }) {
  return (
    <g className="reveillon-bouquet" style={{ animationDelay: `${delay}s` }} stroke={color} strokeWidth={2} strokeLinecap="round">
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8;
        return <line key={i} x1={cx + Math.cos(a) * r * 0.35} y1={cy + Math.sin(a) * r * 0.35} x2={cx + Math.cos(a) * r} y2={cy + Math.sin(a) * r} />;
      })}
    </g>
  );
}

/** Page du Bilan : halo violet, feux d'artifice et confettis derrière, le contenu devant. */
export function ReveillonPage({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <main className="relative isolate overflow-x-clip bg-[radial-gradient(ellipse_at_70%_0%,var(--glow),transparent_55%)]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[700px] overflow-hidden">
        <svg viewBox="0 0 1280 400" preserveAspectRatio="xMidYMid slice" className="absolute inset-x-0 top-0 h-[400px] w-full">
          {BOUQUETS.map(([cx, cy, r, color, delay]) => (
            <Bouquet key={cx} cx={cx} cy={cy} r={r} color={color} delay={delay} />
          ))}
        </svg>
        {CONFETTIS.map(([x, color, delay]) => (
          <span
            key={x}
            className="reveillon-confetti absolute top-0 h-2.5 w-1.5 opacity-60 will-change-transform"
            style={{ left: `${x}%`, background: color, animationDelay: `-${delay}s` }}
          />
        ))}
      </div>
      <div className={className}>{children}</div>
    </main>
  );
}
