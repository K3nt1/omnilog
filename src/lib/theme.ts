// Thème clair / sombre, page par page (v0.16). Partagé par le serveur, le script d'avant affichage et l'interface.

/** Choix d'une page : suivre le système, ou forcer le jour (clair) ou la nuit (sombre). */
export type ThemeMode = "systeme" | "jour" | "nuit";

/** Pages qui ont leur propre thème. La fiche d'une œuvre suit son type ; les profils suivent Amis. */
export const THEME_PAGES = [
  "aujourdhui",
  "calendrier",
  "bibliotheque",
  "films",
  "series",
  "animes",
  "mangas",
  "jeux",
  "comics",
  "amis",
  "bilan",
  "recherche",
  "reglages",
  "importer",
  "compte",
  "idees",
  "admin",
  "autres",
] as const;
export type ThemePage = (typeof THEME_PAGES)[number];

export const THEME_PAGE_LABELS: Record<ThemePage, string> = {
  aujourdhui: "Aujourd'hui",
  calendrier: "Calendrier",
  bibliotheque: "Bibliothèque",
  films: "Films (et leurs fiches)",
  series: "Séries (et leurs fiches)",
  animes: "Animés (et leurs fiches)",
  mangas: "Mangas (et leurs fiches)",
  jeux: "Jeux (et leurs fiches)",
  comics: "Comics (et leurs fiches)",
  amis: "Amis et profils",
  bilan: "Bilan",
  recherche: "Recherche et ajout",
  reglages: "Réglages",
  importer: "Importer",
  compte: "Mon compte",
  idees: "Idées et réclamations",
  admin: "Admin",
  autres: "Autres pages",
};

export const THEME_MODE_LABELS: Record<ThemeMode, string> = { systeme: "Système", jour: "Clair", nuit: "Sombre" };

/** Ambiance (palette et décor) de chaque page ; chacune a sa version jour et sa version nuit. */
export const AMBIANCES: Record<ThemePage, string> = {
  aujourdhui: "papier",
  calendrier: "papier",
  bibliotheque: "videoclub",
  films: "films",
  series: "series",
  animes: "animes",
  mangas: "mangas",
  jeux: "jeux",
  comics: "comics",
  amis: "chaleur",
  bilan: "reveillon",
  recherche: "reseau",
  reglages: "reseau",
  importer: "reseau",
  compte: "reseau",
  idees: "reseau",
  admin: "reseau",
  autres: "reseau",
};

/** Préfixe d'adresse → page (le premier qui correspond). Les slugs de type viennent de labels.ts (TYPE_SLUGS). */
const ROUTES: [RegExp, ThemePage][] = [
  [/^\/(aujourdhui)?$/, "aujourdhui"],
  [/^\/calendrier(\/|$)/, "calendrier"],
  [/^\/bibliotheque(\/|$)/, "bibliotheque"],
  [/^\/(oeuvre\/)?films(\/|$)/, "films"],
  [/^\/(oeuvre\/)?series(\/|$)/, "series"],
  [/^\/(oeuvre\/)?animes(\/|$)/, "animes"],
  [/^\/(oeuvre\/)?mangas(\/|$)/, "mangas"],
  [/^\/(oeuvre\/)?jeux(\/|$)/, "jeux"],
  [/^\/(oeuvre\/)?comics(\/|$)/, "comics"],
  [/^\/(amis|profil)(\/|$)/, "amis"],
  [/^\/bilan(\/|$)/, "bilan"],
  [/^\/(recherche|ajouter)(\/|$)/, "recherche"],
  [/^\/reglages(\/|$)/, "reglages"],
  [/^\/import(\/|$)/, "importer"],
  [/^\/compte(\/|$)/, "compte"],
  [/^\/idees(\/|$)/, "idees"],
  [/^\/admin(\/|$)/, "admin"],
];

/** Page dont une adresse prend le thème. */
export function themePageFor(pathname: string): ThemePage {
  const path = pathname.replace(/\/+$/, "") || "/";
  return ROUTES.find(([re]) => re.test(path))?.[1] ?? "autres";
}

/** Choix enregistrés : seulement « jour » ou « nuit » (une page absente suit le système). */
export type PageThemes = Partial<Record<ThemePage, "jour" | "nuit">>;

export function parseThemes(json: string | null | undefined): PageThemes {
  let raw: unknown;
  try {
    raw = json ? JSON.parse(json) : {};
  } catch {
    return {};
  }
  const out: PageThemes = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw)) {
      if ((THEME_PAGES as readonly string[]).includes(k) && (v === "jour" || v === "nuit")) out[k as ThemePage] = v;
    }
  }
  return out;
}

export const modeOf = (themes: PageThemes, page: ThemePage): ThemeMode => themes[page] ?? "systeme";

/** Bouton : système → clair → sombre → système. */
export const nextMode = (mode: ThemeMode): ThemeMode => (mode === "systeme" ? "jour" : mode === "jour" ? "nuit" : "systeme");

export const isThemePage = (value: unknown): value is ThemePage => typeof value === "string" && (THEME_PAGES as readonly string[]).includes(value);
export const isThemeMode = (value: unknown): value is ThemeMode => value === "systeme" || value === "jour" || value === "nuit";

/** Apparence d'un compte. */
export interface Appearance {
  themes: PageThemes;
  animations: boolean;
}

export const DEFAULT_APPEARANCE: Appearance = { themes: {}, animations: true };

/**
 * Script lancé dans <head> avant tout affichage : il pose la page, l'ambiance et le thème sur <html>
 * (pas de flash clair → sombre). Il reprend themePageFor sous forme de liste de motifs.
 */
export function themeBootScript(appearance: Appearance): string {
  const routes = ROUTES.map(([re, page]) => [re.source, page]);
  return `(function(){try{var A=${JSON.stringify(appearance)},R=${JSON.stringify(routes)},M=${JSON.stringify(AMBIANCES)};window.__omnilogAppearance=A;var p=location.pathname.replace(/\\/+$/,"")||"/",g="autres";for(var i=0;i<R.length;i++){if(new RegExp(R[i][0]).test(p)){g=R[i][1];break}}var h=document.documentElement;h.dataset.page=g;h.dataset.ambiance=M[g];h.dataset.theme=A.themes[g]||"systeme";h.dataset.animations=A.animations?"on":"off"}catch(e){}})();`;
}
