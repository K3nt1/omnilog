"use client";

// Zone de texte enrichi (critiques, commentaires, petits mots) : on sélectionne du texte, puis G, I, S ou B
// (ou Ctrl+B, Ctrl+I, Ctrl+U). Le texte part en HTML très simple ; le serveur le nettoie de toute façon.
import { useEffect, useRef, useState } from "react";
import { editorHtml, sanitizeRich } from "@/lib/rich-text";

type Style = "bold" | "italic" | "underline" | "strikeThrough";

const BUTTONS: { style: Style; label: string; title: string; className: string }[] = [
  { style: "bold", label: "G", title: "Gras (Ctrl+B)", className: "font-black" },
  { style: "italic", label: "I", title: "Italique (Ctrl+I)", className: "font-serif italic" },
  { style: "underline", label: "S", title: "Souligné (Ctrl+U)", className: "underline" },
  { style: "strikeThrough", label: "B", title: "Barré", className: "line-through" },
];

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Contenu de l'éditeur → HTML simple : <b>, <i>, <u>, <s>, liens et citations gardés, lignes en « \n ». */
function serialize(root: HTMLElement): string {
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += escape(node.textContent ?? "");
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    if (tag === "br") {
      out += "\n";
      return;
    }
    const block = tag === "div" || tag === "p";
    // Ligne de l'éditeur (<div>) : nouvelle ligne avant ; une ligne vide (<div><br></div>) n'en ajoute qu'une.
    if (block && out !== "" && !out.endsWith("\n")) out += "\n";
    if (block && node.childNodes.length === 1 && node.firstChild instanceof HTMLBRElement) {
      out += "\n";
      return;
    }
    const style = node.style;
    const wraps: string[] = [];
    if (tag === "b" || tag === "strong" || Number(style.fontWeight) >= 600 || style.fontWeight === "bold") wraps.push("b");
    if (tag === "i" || tag === "em" || style.fontStyle === "italic") wraps.push("i");
    if (tag === "u" || style.textDecorationLine.includes("underline") || style.textDecoration.includes("underline")) wraps.push("u");
    if (tag === "s" || tag === "strike" || tag === "del" || style.textDecorationLine.includes("line-through") || style.textDecoration.includes("line-through")) wraps.push("s");
    if (tag === "blockquote") wraps.push("blockquote");
    const href = tag === "a" ? node.getAttribute("href") : null;
    if (href) out += `<a href="${escape(href).replace(/"/g, "&quot;")}">`;
    for (const w of wraps) out += `<${w}>`;
    node.childNodes.forEach(walk);
    for (const w of [...wraps].reverse()) out += `</${w}>`;
    if (href) out += "</a>";
  };
  root.childNodes.forEach(walk);
  return sanitizeRich(out);
}

/**
 * `value` : le texte au montage (et quand `resetKey` change) ; ensuite l'éditeur garde la main et prévient par `onChange`.
 */
export function RichEditor({
  value,
  onChange,
  placeholder,
  label,
  minRows = 3,
  resetKey,
  autoFocus = false,
  className = "",
}: {
  value: string | null;
  onChange: (html: string) => void;
  placeholder?: string;
  label: string;
  minRows?: number;
  resetKey?: string | number;
  autoFocus?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Record<Style, boolean>>({ bold: false, italic: false, underline: false, strikeThrough: false });
  const [empty, setEmpty] = useState(!value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = editorHtml(value);
    setEmpty(el.textContent === "");
    if (autoFocus) el.focus();
    // Seulement au montage et quand on remet le champ à zéro (resetKey) : pas à chaque frappe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  // Boutons allumés selon le style du texte sélectionné.
  useEffect(() => {
    const update = () => {
      const el = ref.current;
      const selection = document.getSelection();
      if (!el || !selection || !el.contains(selection.anchorNode)) return;
      setActive({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
        strikeThrough: document.queryCommandState("strikeThrough"),
      });
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, []);

  const changed = () => {
    const el = ref.current;
    if (!el) return;
    setEmpty(el.textContent === "");
    onChange(serialize(el));
  };

  const apply = (style: Style) => {
    ref.current?.focus();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(style);
    setActive((a) => ({ ...a, [style]: document.queryCommandState(style) }));
    changed();
  };

  return (
    <div className={`overflow-hidden rounded-lg border border-white/15 bg-white/5 focus-within:border-white/40 ${className}`}>
      <div role="toolbar" aria-label="Mise en forme" className="flex gap-0.5 border-b border-white/10 px-1 py-1">
        {BUTTONS.map((b) => (
          <button
            key={b.style}
            type="button"
            title={b.title}
            aria-label={b.title}
            aria-pressed={active[b.style]}
            // mousedown : garder la sélection dans le texte (sinon le clic la retire avant d'appliquer le style).
            onMouseDown={(e) => {
              e.preventDefault();
              apply(b.style);
            }}
            className={`flex h-8 w-8 items-center justify-center rounded text-sm ${b.className} ${active[b.style] ? "bg-white/20" : "text-white/70 hover:bg-white/10"}`}
          >
            {b.label}
          </button>
        ))}
      </div>
      <div className="relative">
        {empty && placeholder && (
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-2 text-sm text-white/40">
            {placeholder}
          </span>
        )}
        <div
          ref={ref}
          role="textbox"
          aria-multiline="true"
          aria-label={label}
          contentEditable
          suppressContentEditableWarning
          onInput={changed}
          onPaste={(e) => {
            // Texte collé sans sa mise en forme (polices, couleurs d'une page web…).
            e.preventDefault();
            document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
          className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words px-3 py-2 text-sm outline-none"
          style={{ minHeight: `${minRows * 1.5 + 1}rem` }}
        />
      </div>
    </div>
  );
}

/** Case « Contient des spoilers » sous une critique. */
export function SpoilerCheckbox({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-white/70">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-current" />
      ⚠️ Contient des spoilers
      <span className="text-xs text-white/45">(cachée aux amis qui n&apos;en sont pas encore là)</span>
    </label>
  );
}
