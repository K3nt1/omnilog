"use client";

import { useState } from "react";

const chip = "rounded-full px-3 py-1 text-sm ring-1 transition";
const toggle = (on: boolean) => `${chip} ${on ? "bg-emerald-500/25 text-emerald-50 ring-emerald-400/50" : "bg-white/5 text-white/70 ring-white/10 hover:bg-white/10"}`;
const field = "rounded-lg border border-white/15 bg-neutral-950 px-3 py-1.5 text-sm outline-none focus:border-white/40";

/**
 * « Joué sur » : les plateformes où tu as joué au jeu (sorties du jeu, celles où tu l'as, ou une autre), indépendamment
 * de « Je l'ai sur ». Chaque changement est enregistré aussitôt.
 */
export function PlayedOnPanel({ entryId, suggestions, initial }: { entryId: number; suggestions: string[]; initial: string[] }) {
  const [list, setList] = useState<string[]>(initial);
  const [other, setOther] = useState<string | null>(null);
  const [state, setState] = useState<{ saving: boolean; error: string | null }>({ saving: false, error: null });
  const has = (p: string) => list.some((x) => x.toLowerCase() === p.toLowerCase());
  const shown = [...suggestions, ...list.filter((p) => !suggestions.some((s) => s.toLowerCase() === p.toLowerCase()))];

  async function save(next: string[]) {
    const previous = list;
    setList(next);
    setState({ saving: true, error: null });
    try {
      const res = await fetch(`/api/library/${entryId}/joue-sur`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platforms: next }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Enregistrement impossible.");
      setState({ saving: false, error: null });
    } catch (e) {
      setList(previous);
      setState({ saving: false, error: e instanceof Error ? e.message : "Enregistrement impossible." });
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {shown.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={has(p)}
            onClick={() => save(has(p) ? list.filter((x) => x.toLowerCase() !== p.toLowerCase()) : [...list, p])}
            className={toggle(has(p))}
          >
            {has(p) ? "✓ " : ""}
            {p}
          </button>
        ))}
        {other === null ? (
          <button type="button" onClick={() => setOther("")} className={`${chip} bg-white/5 text-white/60 ring-white/10 hover:bg-white/10`}>
            + Autre plateforme
          </button>
        ) : (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = other.trim();
              if (name && !has(name)) void save([...list, name]);
              setOther(null);
            }}
          >
            <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={60} placeholder="Ex. Wii U" className={`${field} w-40`} autoFocus aria-label="Autre plateforme" />
            <button type="submit" className="text-sm text-white/70 hover:text-white">
              Ajouter
            </button>
          </form>
        )}
      </div>
      <p className="text-xs text-white/50">
        {state.saving ? "Enregistrement…" : state.error ? <span className="text-rose-400">{state.error}</span> : "Là où tu y as joué, même sans l'avoir (une démo, chez un ami…)."}
      </p>
    </div>
  );
}
