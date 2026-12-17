// Comptes (migration 0023) : l'identifiant d'un compte est un type à part, pour que le vérificateur de types
// refuse un nombre quelconque (un identifiant d'œuvre ou d'entrée passé par erreur à la place du compte).

import type { Appearance } from "./theme";

export type UserId = number & { readonly __brand: "UserId" };

/** Seul endroit où un nombre devient un compte : la ligne users vient d'être lue (ou c'est un test). */
export const asUserId = (id: number) => id as UserId;

/** Le compte d'origine (migration 0002) : le tien. */
export const OWNER_USER_ID = asUserId(1);

export interface CurrentUser {
  id: UserId;
  email: string;
  /** null tant que le pseudo n'est pas choisi (page « Choisis ton pseudo », PR 1b). */
  username: string | null;
  isAdmin: boolean;
  /** Thème de chaque page et animations (migration 0031). */
  appearance: Appearance;
  /** Visite guidée déjà vue ou passée (migration 0033) ; false : elle se lance sur Aujourd'hui. */
  tourSeen: boolean;
  /** Dernière version dont il a vu les nouveautés (migration 0034) ; null : aucune. */
  seenVersion: string | null;
  /** Couleur de l'icône de l'app et de l'onglet (migration 0035). */
  appIcon: AppIcon;
  /** Version de sa photo de profil (migration 0036) ; null : pas de photo. */
  avatarVersion: number | null;
}

/** Les deux versions de l'icône (fond bleu nuit ou crème). */
export type AppIcon = "sombre" | "clair";
export const APP_ICONS: AppIcon[] = ["sombre", "clair"];

/** Pseudo valide : 3 à 20 caractères, lettres, chiffres, « _ », « - » et « . ». */
export const USERNAME_RE = /^[\p{L}\p{N}_.-]{3,20}$/u;
