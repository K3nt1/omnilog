// Photo de profil (v1.1) : une image carrée déjà recadrée et réduite par le navigateur, vérifiée ici.
// On ne fait confiance ni au type annoncé ni à la taille : on lit les premiers octets du fichier.

/** Taille maximale de l'image reçue (256 × 256 en WebP ou JPEG : bien moins en pratique). */
export const AVATAR_MAX_BYTES = 120_000;
export type AvatarMime = "image/webp" | "image/jpeg";

/** Type réel d'après les premiers octets (WebP : RIFF….WEBP ; JPEG : FF D8 FF), ou null si ce n'est ni l'un ni l'autre. */
export function sniffAvatar(bytes: Uint8Array): AvatarMime | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Adresse de la photo d'un membre (versionnée : le navigateur la garde jusqu'à la suivante). */
export const avatarUrl = (username: string, version: number) => `/api/photo/${encodeURIComponent(username)}?v=${version}`;
