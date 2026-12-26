"use client";

import { useEffect, useState } from "react";
import { playedOnLabel, samePlayedOn, type PlayedOn } from "@/lib/played-on-shared";
import { EmulatorForm, OtherPlatform } from "./OwnershipPanel";

const chip = "rounded-full px-3 py-1 text-sm ring-1 transition";
const toggle = (on: boolean) => `${chip} ${on ? "bg-emerald-500/25 text-emerald-50 ring-emerald-400/50" : "bg-white/5 text-white/70 ring-white/10 hover:bg-white/10"}`;

const native = (platform: string): PlayedOn => ({ platform, emulated: false, device: null, emulator: null });
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * « Joué sur » : les plateformes où tu as joué au jeu, indépendamment de « Je l'ai sur ». Mêmes propositions :
 * les plateformes de sortie (et celles où tu l'as), une autre plateforme, ou un émulateur. Chaque changement est enregistré aussitôt.
 */
export function PlayedOnPanel({ entryId, suggestions, initial }: { entryId: number; suggestions: string[]; initial: PlayedOn[] }) {
  const [list, setList] = useState<PlayedOn[]>(initial);
  const [adding, setAdding] = useState<"platform" | "emulator" | null>(null);
  const [known, setKnown] = useState<string[]>([]);
  const [state, setState] = useState<{ saving: boolean; error: string | null }>({ saving: false, error: null });

  // Plateformes de la bibliothèque (mêmes noms que les filtres), pour « Autre plateforme » et la console émulée.
  useEffect(() => {
    if (!adding) return;
    let cancelled = false;
    fetch("/api/manuel/plateformes")
      .then((res) => res.json() as Promise<{ platforms?: string[] }>)
      .then((json) => {
        if (!cancelled) setKnown(json.platforms ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [adding]);

  const has = (p: string) => list.some((x) => !x.emulated && same(x.platform, p));
  const platforms = [...suggestions, ...list.filter((x) => !x.emulated && !suggestions.some((s) => same(s, x.platform))).map((x) => x.platform)];
  const emulated = list.filter((x) => x.emulated);

  async function save(next: PlayedOn[]) {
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

  const add = (line: PlayedOn) => {
    setAdding(null);
    if (!list.some((x) => samePlayedOn(x, line))) void save([...list, line]);
  };

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-2">
        {platforms.map((p) => (
          <li key={p}>
            <button
              type="button"
              aria-pressed={has(p)}
              onClick={() => save(has(p) ? list.filter((x) => x.emulated || !same(x.platform, p)) : [...list, native(p)])}
              className={toggle(has(p))}
            >
              {has(p) ? "✓ " : ""}
              {p}
            </button>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => setAdding(adding === "platform" ? null : "platform")} className={`${chip} text-white/60 ring-white/10 hover:text-white`}>
            + Autre plateforme
          </button>
        </li>
        <li>
          <button type="button" onClick={() => setAdding(adding === "emulator" ? null : "emulator")} className={`${chip} text-white/60 ring-white/10 hover:text-white`}>
            + Émulateur
          </button>
        </li>
      </ul>

      {adding === "platform" && <OtherPlatform known={known.filter((p) => !platforms.some((x) => same(x, p)))} onAdd={(p) => add(native(p))} />}
      {adding === "emulator" && <EmulatorForm known={known} onAdd={(e) => add({ ...e, emulated: true })} />}

      {emulated.length > 0 && (
        <ul className="space-y-1 text-sm">
          {emulated.map((x) => (
            <li key={playedOnLabel(x)} className="flex flex-wrap items-center gap-2">
              <span>🕹 {playedOnLabel(x)}</span>
              <button type="button" onClick={() => void save(list.filter((y) => y !== x))} className="text-xs text-white/50 hover:text-rose-300">
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-white/50">
        {state.saving ? "Enregistrement…" : state.error ? <span className="text-rose-400">{state.error}</span> : "Là où tu y as joué, même sans l'avoir (une démo, chez un ami…)."}
      </p>
    </div>
  );
}
