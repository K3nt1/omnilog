import { Fragment, type ReactNode } from "react";
import { decodeEntities } from "@/lib/rich-text";

// Les critiques Letterboxd sont exportées en HTML simple (<i>, <b>, <a href>, <br>, <p>…).
// On ne les injecte jamais telles quelles dans la page : on les convertit en éléments React,
// en ne gardant que quelques balises sûres (le reste est affiché comme du texte).

export { decodeEntities, htmlToPlain } from "@/lib/rich-text";

type Node = { tag: string; href?: string; children: (Node | string)[] };

const ALLOWED = new Set(["i", "em", "b", "strong", "a", "p", "blockquote", "u", "s", "strike", "del"]);

function parse(html: string): (Node | string)[] {
  const root: Node = { tag: "root", children: [] };
  const stack: Node[] = [root];
  const re = /<(\/?)([a-z0-9]+)([^>]*)>/gi;
  let last = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m.index > last) stack[stack.length - 1].children.push(decodeEntities(html.slice(last, m.index)));
    last = re.lastIndex;
    const [, closing, rawTag, attrs] = m;
    const tag = rawTag.toLowerCase();
    if (tag === "br") {
      stack[stack.length - 1].children.push("\n");
      continue;
    }
    if (!ALLOWED.has(tag)) continue; // balise inconnue : ignorée, son texte reste
    if (closing) {
      const index = stack.map((n) => n.tag).lastIndexOf(tag);
      if (index > 0) stack.length = index;
      continue;
    }
    const href = tag === "a" ? /href="([^"]*)"/i.exec(attrs)?.[1] : undefined;
    const node: Node = { tag, href: href && /^https?:\/\//i.test(href) ? decodeEntities(href) : undefined, children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  if (last < html.length) stack[stack.length - 1].children.push(decodeEntities(html.slice(last)));
  return root.children;
}

function render(nodes: (Node | string)[], key = "n"): ReactNode[] {
  return nodes.map((node, i) => {
    const k = `${key}-${i}`;
    if (typeof node === "string") return <Fragment key={k}>{node}</Fragment>;
    const children = render(node.children, k);
    switch (node.tag) {
      case "i":
      case "em":
        return <em key={k}>{children}</em>;
      case "b":
      case "strong":
        return <strong key={k}>{children}</strong>;
      case "u":
        return <u key={k}>{children}</u>;
      case "s":
      case "strike":
      case "del":
        return <s key={k}>{children}</s>;
      case "blockquote":
        return (
          <blockquote key={k} className="my-1 border-l-2 border-white/20 pl-3 text-white/70">
            {children}
          </blockquote>
        );
      case "p":
        return (
          <span key={k} className="block [&:not(:first-child)]:mt-3">
            {children}
          </span>
        );
      case "a":
        return node.href ? (
          <a key={k} href={node.href} target="_blank" rel="noopener noreferrer nofollow" className="text-sky-300 underline">
            {children}
          </a>
        ) : (
          <Fragment key={k}>{children}</Fragment>
        );
      default:
        return <Fragment key={k}>{children}</Fragment>;
    }
  });
}

/** Critique (HTML Letterboxd ou texte saisi ici) affichée sans risque. */
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  return <div className={`whitespace-pre-line ${className}`}>{render(parse(text))}</div>;
}
