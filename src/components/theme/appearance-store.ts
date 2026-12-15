// Apparence côté navigateur : choix de thème par page et animations, posés sur <html>.
// Valeurs de départ : celles du script d'avant affichage (window.__omnilogAppearance), lues du compte par le serveur.
import { AMBIANCES, DEFAULT_APPEARANCE, modeOf, themePageFor, type Appearance, type ThemeMode, type ThemePage } from "@/lib/theme";

declare global {
  interface Window {
    __omnilogAppearance?: Appearance;
  }
}

let state: Appearance = DEFAULT_APPEARANCE;
let started = false;
const listeners = new Set<() => void>();

function current(): Appearance {
  if (!started && typeof window !== "undefined") {
    started = true;
    state = window.__omnilogAppearance ?? DEFAULT_APPEARANCE;
  }
  return state;
}

function emit(next: Appearance) {
  state = next;
  if (typeof window !== "undefined") {
    window.__omnilogAppearance = next;
    applyToDocument(window.location.pathname);
  }
  listeners.forEach((l) => l());
}

export const appearanceStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: (): Appearance => current(),
  /** Rendu serveur : rien n'est encore connu, « système » partout. */
  getServer: () => DEFAULT_APPEARANCE,
  setTheme(page: ThemePage, mode: ThemeMode) {
    const themes = { ...current().themes };
    if (mode === "systeme") delete themes[page];
    else themes[page] = mode;
    emit({ ...current(), themes });
  },
  setAnimations(on: boolean) {
    emit({ ...current(), animations: on });
  },
  reset() {
    emit({ ...current(), themes: {} });
  },
  /** Revenir à un état précédent (enregistrement refusé). */
  restore(previous: Appearance) {
    emit(previous);
  },
};

/** Pose la page, l'ambiance, le thème et les animations sur <html> pour l'adresse donnée. */
export function applyToDocument(pathname: string) {
  const page = themePageFor(pathname);
  const a = current();
  const html = document.documentElement;
  html.dataset.page = page;
  html.dataset.ambiance = AMBIANCES[page];
  html.dataset.theme = modeOf(a.themes, page);
  html.dataset.animations = a.animations ? "on" : "off";
}

/** Enregistre un réglage d'apparence sur le compte ; false si le serveur l'a refusé. */
export async function saveAppearance(body: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch("/api/compte/theme", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return res.ok;
  } catch {
    return false;
  }
}
