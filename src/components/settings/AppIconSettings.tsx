"use client";

// Réglages → Icône de l'app : sombre ou clair, pour l'onglet du navigateur et l'app installée.
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppIcon } from "@/lib/user";

const CHOICES: { icon: AppIcon; label: string; hint: string }[] = [
  { icon: "sombre", label: "Sombre", hint: "fond bleu nuit" },
  { icon: "clair", label: "Clair", hint: "fond crème" },
];

export function AppIconSettings({ initial }: { initial: AppIcon }) {
  const router = useRouter();
  const [icon, setIcon] = useState<AppIcon>(initial);
  const [error, setError] = useState<string | null>(null);

  const choose = async (next: AppIcon) => {
    if (next === icon) return;
    const previous = icon;
    setIcon(next);
    setError(null);
    // L'onglet change tout de suite.
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute("href", `/favicon-${next}.svg`);
    try {
      const res = await fetch("/api/compte/icone", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ icon: next }) });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setIcon(previous);
      document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute("href", `/favicon-${previous}.svg`);
      setError("Le changement n'a pas pu être enregistré. Réessaie.");
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-white/70">L&apos;icône de l&apos;app installée et celle de l&apos;onglet du navigateur.</p>
      <div role="radiogroup" aria-label="Icône de l'app" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CHOICES.map((c) => (
          <button
            key={c.icon}
            type="button"
            role="radio"
            aria-checked={icon === c.icon}
            onClick={() => choose(c.icon)}
            className={`flex min-w-0 items-center gap-3 rounded-xl p-3 text-left ${icon === c.icon ? "border-2 border-sky-400 bg-sky-400/10" : "border border-white/15 hover:border-white/35"}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/favicon-${c.icon}.svg`} alt="" width={56} height={56} className="h-14 w-14 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{c.label}</span>
              <span className="block text-xs text-white/60">{c.hint}</span>
            </span>
            <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full ${icon === c.icon ? "border-[5px] border-sky-400" : "border-2 border-white/40"}`} />
          </button>
        ))}
      </div>
      <p className="text-xs text-white/55">
        L&apos;onglet change tout de suite. Sur téléphone, l&apos;icône de l&apos;app installée se met à jour au bout de quelques jours sur Android ; sur
        iPhone, il faut réinstaller l&apos;app.
      </p>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
