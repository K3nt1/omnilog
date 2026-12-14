// Texte enrichi des critiques, commentaires et petits mots : gras, italique, souligné, barré (et, pour les critiques
// importées de Letterboxd, liens, citations, paragraphes). Le texte est gardé en HTML très simple ; le serveur le
// nettoie toujours lui-même (jamais de confiance dans ce qu'envoie le navigateur) : seules ces balises restent.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    const lower = code.toLowerCase();
    try {
      if (lower.startsWith("#x")) return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
      if (lower.startsWith("#")) return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
    } catch {
      return match;
    }
    return ENTITIES[lower] ?? match;
  });
}

/** Version texte : retours à la ligne gardés, balises retirées (aperçus, test « critique vide »). */
export function htmlToPlain(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, (_m, href: string, label: string) => (label === href ? href : `${label} (${href})`))
      .replace(/<[^>]+>/g, ""),
  ).trim();
}

/** Vrai si le texte n'a rien à lire (vide, espaces ou balises seules). */
export const isBlankRich = (html: string | null | undefined) => !html || htmlToPlain(html) === "";

const escapeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Balises gardées, sous leur forme unique (strong → b, em → i, strike / del → s). */
const CANONICAL: Record<string, string> = { b: "b", strong: "b", i: "i", em: "i", u: "u", s: "s", strike: "s", del: "s", a: "a", blockquote: "blockquote" };
/** Balises de bloc (éditeur, paragraphes Letterboxd) : remplacées par des retours à la ligne. */
const BLOCKS = new Set(["div", "p"]);

/**
 * Nettoie un texte enrichi : ne garde que gras, italique, souligné, barré, citations et liens http(s), referme ce qui
 * reste ouvert, échappe tout le reste. Le texte brut (critiques d'avant l'éditeur) passe tel quel.
 */
export function sanitizeRich(input: string): string {
  let out = "";
  const open: string[] = [];
  const re = /<(\/?)([a-z][a-z0-9]*)\b([^<>]*)>/gi;
  let last = 0;
  const text = (chunk: string) => {
    out += escapeText(decodeEntities(chunk));
  };
  const newline = () => {
    if (out !== "" && !out.endsWith("\n")) out += "\n";
  };
  for (let m = re.exec(input); m; m = re.exec(input)) {
    text(input.slice(last, m.index));
    last = re.lastIndex;
    const [, closing, rawTag, attrs] = m;
    const tag = rawTag.toLowerCase();
    if (tag === "br") {
      out += "\n";
      continue;
    }
    if (BLOCKS.has(tag)) {
      // Paragraphe : une ligne vide avant ; ligne de l'éditeur (<div>) : un simple retour à la ligne.
      if (!closing) newline();
      if (!closing && tag === "p" && out !== "" && !out.endsWith("\n\n")) out += "\n";
      continue;
    }
    const canonical = CANONICAL[tag];
    if (!canonical) continue; // balise inconnue : ignorée, son texte reste
    if (closing) {
      const index = open.lastIndexOf(canonical);
      if (index === -1) continue;
      // Referme aussi ce qui a été ouvert à l'intérieur et laissé ouvert.
      while (open.length > index) out += `</${open.pop()}>`;
      continue;
    }
    if (canonical === "a") {
      const href = /href\s*=\s*"([^"]*)"/i.exec(attrs)?.[1];
      const url = href ? decodeEntities(href) : "";
      if (!/^https?:\/\/[^\s"<>]+$/i.test(url)) continue;
      out += `<a href="${escapeText(url).replace(/"/g, "&quot;")}">`;
    } else {
      out += `<${canonical}>`;
    }
    open.push(canonical);
  }
  text(input.slice(last));
  while (open.length > 0) out += `</${open.pop()}>`;
  // Balises vides (<b></b>) et retours à la ligne en trop.
  let previous = "";
  while (previous !== out) {
    previous = out;
    out = out.replace(/<(b|i|u|s|blockquote)><\/\1>/g, "");
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

/** Ce que l'éditeur affiche : le texte nettoyé, les retours à la ligne en <br>. */
export const editorHtml = (stored: string | null | undefined) => (stored ? sanitizeRich(stored).replace(/\n/g, "<br>") : "");

/** Texte enrichi nettoyé, ou null s'il n'y a rien à lire (champ facultatif). */
export const richOrNull = (value: string | null | undefined) => {
  if (value === null || value === undefined) return null;
  const clean = sanitizeRich(value);
  return isBlankRich(clean) ? null : clean;
};
