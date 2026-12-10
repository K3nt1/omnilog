"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { modeOf, nextMode, THEME_MODE_LABELS, themePageFor, type Appearance, type ThemeMode } from "@/lib/theme";
import { applyToDocument, appearanceStore, saveAppearance } from "./appearance-store";

const ICONS: Record<ThemeMode, React.ReactNode> = {
  systeme: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  jour: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  nuit: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
};

/**
 * Barre du haut : thème de la page affichée, un seul bouton qui tourne système → clair → sombre.
 * Le choix est propre à la page (la fiche d'une œuvre suit son type, les profils suivent Amis) et retenu sur le compte.
 */
export function ThemeButton() {
  const pathname = usePathname();
  const appearance = useSyncExternalStore<Appearance>(appearanceStore.subscribe, appearanceStore.get, appearanceStore.getServer);
  const page = themePageFor(pathname);
  const mode = modeOf(appearance.themes, page);

  // Changement de page sans rechargement : la nouvelle page prend son propre thème.
  useEffect(() => {
    applyToDocument(pathname);
  }, [pathname, appearance]);

  async function cycle() {
    const previous = appearanceStore.get();
    const next = nextMode(mode);
    appearanceStore.setTheme(page, next);
    if (!(await saveAppearance({ page, mode: next }))) appearanceStore.restore(previous);
  }

  const label = `Thème de cette page : ${THEME_MODE_LABELS[mode]}. Passer à : ${THEME_MODE_LABELS[nextMode(mode)]}`;
  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={label}
      title={label}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/25 text-white/80 hover:border-white/50 hover:text-white"
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {ICONS[mode]}
      </svg>
    </button>
  );
}
