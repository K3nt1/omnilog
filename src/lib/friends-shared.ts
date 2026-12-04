// Amis : réglages de partage et libellés, partagés par le serveur et l'interface.

/** Ce que tes amis voient (tout, par défaut). Le top 3 est toujours visible ; une œuvre masquée ne l'est jamais. */
export interface Privacy {
  /** Activité : ce que tu vois, lis, joues, notes (page Amis, activité des pages de type). */
  activity: boolean;
  /** Calendrier (mois et année). */
  calendar: boolean;
  /** Bibliothèque complète (tous les statuts). */
  library: boolean;
  /** Watchlist / backlog (à voir, à lire, à jouer). */
  lists: boolean;
  /** Envies (jeux). */
  wishlist: boolean;
  /** Notes (étoiles). */
  ratings: boolean;
  /** Critiques (textes), critiques de saison comprises. */
  reviews: boolean;
  /** Bilan de l'année. */
  bilan: boolean;
  /** Focus du moment. */
  focus: boolean;
}

export const PRIVACY_KEYS = ["activity", "calendar", "library", "lists", "wishlist", "ratings", "reviews", "bilan", "focus"] as const satisfies readonly (keyof Privacy)[];

export const PRIVACY_LABELS: Record<keyof Privacy, string> = {
  activity: "Mon activité (ce que je vois, lis, joue et note)",
  calendar: "Mon calendrier",
  library: "Ma bibliothèque complète",
  lists: "Ma watchlist et mon backlog",
  wishlist: "Mes envies",
  ratings: "Mes notes",
  reviews: "Mes critiques",
  bilan: "Mes bilans de l'année",
  focus: "Mes focus",
};

export const DEFAULT_PRIVACY: Privacy = {
  activity: true,
  calendar: true,
  library: true,
  lists: true,
  wishlist: true,
  ratings: true,
  reviews: true,
  bilan: true,
  focus: true,
};

/** Réglages enregistrés (JSON, peut-être incomplet ou abîmé) → réglages complets ; ce qui manque est visible. */
export function parsePrivacy(json: string | null | undefined): Privacy {
  let raw: Record<string, unknown> = {};
  try {
    raw = json ? (JSON.parse(json) as Record<string, unknown>) : {};
  } catch {
    raw = {};
  }
  return Object.fromEntries(PRIVACY_KEYS.map((k) => [k, raw[k] !== false])) as unknown as Privacy;
}

/** Réglages envoyés par l'interface : seulement des booléens connus. */
export function cleanPrivacy(value: unknown): Partial<Privacy> | null {
  if (!value || typeof value !== "object") return null;
  const out: Partial<Privacy> = {};
  for (const [k, v] of Object.entries(value)) {
    if (!(PRIVACY_KEYS as readonly string[]).includes(k) || typeof v !== "boolean") return null;
    out[k as keyof Privacy] = v;
  }
  return out;
}

/** Lien avec un autre compte, vu de toi. */
export type Relation = "self" | "friend" | "sent" | "received" | "none";

/** Adresse du profil d'un compte. */
export const profileHref = (username: string) => `/amis/${encodeURIComponent(username)}`;
