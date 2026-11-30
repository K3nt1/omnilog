// Vérification du jeton que Cloudflare Access ajoute à chaque requête (en-tête Cf-Access-Jwt-Assertion) :
// signature RS256 avec les clés publiques de l'équipe Access, application (aud), émetteur (iss) et expiration.
// On ne se fie jamais à un en-tête d'email seul, qu'une requête pourrait inventer.
// https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/

export interface AccessConfig {
  /** Domaine de l'équipe Access, sans https:// (ex. « monequipe.cloudflareaccess.com »). */
  teamDomain: string;
  /** « Application Audience (AUD) Tag » de l'application Access. */
  aud: string;
}

interface Jwk {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}

export type FetchCerts = (teamDomain: string) => Promise<Jwk[]>;

const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const decodeJson = (part: string) => JSON.parse(new TextDecoder().decode(fromB64url(part))) as Record<string, unknown>;

/** Domaine d'équipe propre : « https://x.cloudflareaccess.com/ » → « x.cloudflareaccess.com ». */
export const cleanTeamDomain = (value: string) => value.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");

/** Clés publiques de l'équipe, gardées une heure en mémoire (un appel sortant par isolat et par heure). */
let certsMemo: { domain: string; at: number; keys: Jwk[] } | null = null;
const CERTS_TTL = 3600_000;

export const fetchAccessCerts: FetchCerts = async (teamDomain) => {
  const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Clés Access indisponibles (${res.status})`);
  const body = (await res.json()) as { keys?: Jwk[] };
  return body.keys ?? [];
};

async function keyFor(kid: string, teamDomain: string, fetchCerts: FetchCerts, now: number): Promise<Jwk | null> {
  const fresh = certsMemo && certsMemo.domain === teamDomain && now - certsMemo.at < CERTS_TTL;
  let key = fresh ? certsMemo!.keys.find((k) => k.kid === kid) : undefined;
  // Clé inconnue : Access a pu changer de clé (rotation), on relit une fois.
  if (!key) {
    const keys = await fetchCerts(teamDomain);
    certsMemo = { domain: teamDomain, at: now, keys };
    key = keys.find((k) => k.kid === kid);
  }
  return key ?? null;
}

/** Pour les tests : oublie les clés gardées en mémoire. */
export const resetAccessCerts = () => {
  certsMemo = null;
};

/**
 * Email du jeton s'il est valide (signature, application, émetteur, dates), sinon null.
 * Une erreur réseau en lisant les clés est remontée (la requête échoue plutôt que de laisser passer).
 */
export async function verifyAccessJwt(
  token: string,
  config: AccessConfig,
  fetchCerts: FetchCerts = fetchAccessCerts,
  now = Date.now(),
): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodeJson(parts[0]);
    payload = decodeJson(parts[1]);
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
  const teamDomain = cleanTeamDomain(config.teamDomain);
  const jwk = await keyFor(header.kid, teamDomain, fetchCerts, now);
  if (!jwk || jwk.kty !== "RSA") return null;
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  let signature: Uint8Array<ArrayBuffer>;
  try {
    signature = fromB64url(parts[2]);
  } catch {
    return null;
  }
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(config.aud.trim())) return null;
  if (payload.iss !== `https://${teamDomain}`) return null;
  const seconds = Math.floor(now / 1000);
  // Une minute de marge pour les horloges.
  if (typeof payload.exp !== "number" || payload.exp < seconds - 60) return null;
  if (typeof payload.nbf === "number" && payload.nbf > seconds + 60) return null;
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  return email || null;
}
