// Ambiance « papier » (Aujourd'hui, Calendrier) : la feuille d'éphéméride du jour.

const fmt = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { ...options, timeZone: "UTC" });

/**
 * Feuille d'éphéméride (« Jeudi · 10 · décembre 2026 ») : deux anneaux, le bandeau du jour, le grand chiffre.
 * Elle se déplie à l'ouverture ; en grand format, elle se soulève de temps en temps comme une page qu'on va arracher.
 */
export function Ephemeride({ day, size = "lg" }: { day: string; size?: "sm" | "lg" }) {
  const big = size === "lg";
  const weekday = fmt(day, { weekday: "long" });
  return (
    <div className={`ephemeride-depli relative shrink-0 ${big ? "w-40 sm:w-48" : "w-28"}`} role="img" aria-label={fmt(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}>
      {big && <div aria-hidden="true" className="absolute inset-0 translate-x-2 translate-y-2 rounded-[10px] border border-white/10 bg-neutral-700/40" />}
      <div aria-hidden="true" className={`${big ? "ephemeride-souleve" : ""} relative overflow-hidden rounded-[10px] bg-neutral-900 shadow-[0_12px_28px_rgb(0_0_0/0.14)] ring-1 ring-white/10`}>
        <div className="-mt-1.5 flex justify-center gap-16">
          {[0, 1].map((i) => (
            <span key={i} className="h-5 w-2.5 rounded-md border border-black/30 bg-gradient-to-b from-[#8d877e] to-[#d8d2c6]" />
          ))}
        </div>
        <div className="bg-accent py-1 text-center text-xs font-semibold uppercase tracking-[0.14em] text-[#fff]">{weekday}</div>
        <p className={`text-center font-display font-bold leading-[1.05] ${big ? "text-[88px] sm:text-[104px]" : "text-6xl"}`}>{Number(day.slice(8))}</p>
        <p className={`text-center text-white/60 ${big ? "mb-3 text-sm" : "mb-2 text-xs"}`}>{fmt(day, { month: "long", year: "numeric" })}</p>
      </div>
    </div>
  );
}
