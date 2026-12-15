/** Carte de section des pages communes (réglages, compte, idées, administration) : style « réseau ». */
export function SectionCard({ title, children, tone }: { title: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <section
      className={`min-w-0 space-y-3 rounded-[14px] border bg-black/85 p-5 ${tone === "danger" ? "border-red-400/40" : "border-white/15"}`}
    >
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-white/60">{title}</h2>
      {children}
    </section>
  );
}
