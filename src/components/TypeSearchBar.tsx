"use client";

import Link from "next/link";
import { useState } from "react";
import { addSearchHref, TYPE_LABELS } from "@/lib/labels";
import type { MediaType } from "@/lib/types";

/**
 * Page d'un type : chercher dans sa liste, ou « + Ajouter » qui ouvre la recherche avec le texte tapé
 * et ce seul type coché (« Cats » depuis Films → recherche « Cats », filtre Films).
 */
export function TypeSearchBar({ type, listPath }: { type: MediaType; listPath: string }) {
  const [text, setText] = useState("");
  const label = TYPE_LABELS[type].toLowerCase();
  return (
    <>
      <form action={listPath} className="flex">
        <input
          type="search"
          name="q"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Chercher dans mes ${label}…`}
          aria-label={`Chercher dans mes ${label}`}
          className="w-56 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-white/40"
        />
      </form>
      <Link href={listPath} className="rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
        Toute la liste
      </Link>
      <Link
        href={addSearchHref(text, type)}
        title={text.trim() ? `Chercher « ${text.trim()} » parmi les ${label} à ajouter` : `Ajouter des ${label}`}
        className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-white/90"
      >
        + Ajouter
      </Link>
    </>
  );
}
