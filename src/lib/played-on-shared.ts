// « Joué sur » (migrations 0042, 0044) : type et libellés partagés entre la fiche (client) et le serveur.

/** Une plateforme où le jeu a été joué : la console elle-même, ou émulée (appareil et émulateur facultatifs). */
export interface PlayedOn {
  platform: string;
  emulated: boolean;
  device: string | null;
  emulator: string | null;
}

/** Valeur du filtre « Joué sur » pour les parties émulées (les autres valeurs sont des noms de plateforme). */
export const PLAYED_ON_EMULATED = "émulateur";

/** « PS2 », ou « PS2 · émulé (PC, PCSX2) ». */
export function playedOnLabel(p: PlayedOn): string {
  if (!p.emulated) return p.platform;
  const how = [p.device, p.emulator].filter(Boolean).join(", ");
  return `${p.platform} · émulé${how ? ` (${how})` : ""}`;
}

const lower = (s: string | null) => (s ?? "").toLowerCase();

/** Même ligne (casse ignorée). */
export function samePlayedOn(a: PlayedOn, b: PlayedOn): boolean {
  return (
    lower(a.platform) === lower(b.platform) && a.emulated === b.emulated && lower(a.device) === lower(b.device) && lower(a.emulator) === lower(b.emulator)
  );
}
