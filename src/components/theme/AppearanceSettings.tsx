"use client";

import { useState, useSyncExternalStore } from "react";
import { modeOf, THEME_MODE_LABELS, THEME_PAGE_LABELS, THEME_PAGES, type Appearance, type ThemeMode, type ThemePage } from "@/lib/theme";
import { appearanceStore, saveAppearance } from "./appearance-store";

const MODES: ThemeMode[] = ["systeme", "jour", "nuit"];

/** Réglages → Apparence : animations, thème de chaque page, et retour de toutes les pages au thème du système. */
export function AppearanceSettings() {
  const appearance = useSyncExternalStore<Appearance>(appearanceStore.subscribe, appearanceStore.get, appearanceStore.getServer);
  const [error, setError] = useState<string | null>(null);

  async function save(apply: () => void, body: Record<string, unknown>) {
    const previous = appearanceStore.get();
    apply();
    setError(null);
    if (!(await saveAppearance(body))) {
      appearanceStore.restore(previous);
      setError("Réglage non enregistré : réessaie.");
    }
  }

  const custom = Object.keys(appearance.themes).length;
  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={appearance.animations}
          onChange={() => save(() => appearanceStore.setAnimations(!appearance.animations), { animations: !appearance.animations })}
          className="h-4 w-4 accent-sky-500"
        />
        Animations
      </label>
      <p className="-mt-2 text-xs text-white/50">Coupées, rien ne bouge. Elles le sont aussi quand ton appareil demande moins de mouvement.</p>

      <div>
        <p className="mb-2 text-sm">
          Thème de chaque page <span className="text-white/50">· le bouton en haut change celui de la page affichée</span>
        </p>
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {THEME_PAGES.map((page: ThemePage) => (
            <li key={page} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-white/80">{THEME_PAGE_LABELS[page]}</span>
              <select
                value={modeOf(appearance.themes, page)}
                onChange={(e) => {
                  const mode = e.target.value as ThemeMode;
                  void save(() => appearanceStore.setTheme(page, mode), { page, mode });
                }}
                aria-label={`Thème : ${THEME_PAGE_LABELS[page]}`}
                className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-sm"
              >
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {THEME_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        disabled={custom === 0}
        onClick={() => save(() => appearanceStore.reset(), { reset: true })}
        className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-40"
      >
        Remettre toutes les pages sur le thème du système
      </button>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
