"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { LibraryCard } from "@/lib/browse-shared";
import { ficheHref, starsLabel, TYPE_LABELS } from "@/lib/labels";
import type { MediaType } from "@/lib/types";

function Poster({ card, rank }: { card: LibraryCard; rank: number }) {
  return (
    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-white/10">
      {card.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full items-center justify-center p-2 text-center text-xs text-white/60">{card.title}</span>
      )}
      <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 text-xs font-bold">{rank}</span>
    </div>
  );
}

/** Page d'un type : « Mon top 3 », choisi parmi toute ta bibliothèque de ce type. Le top 1 est visible de tous les comptes. */
export function TopThree({ type, initial }: { type: MediaType; initial: LibraryCard[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState(initial);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LibraryCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Recherche dans ta bibliothèque (un peu après la dernière frappe).
  useEffect(() => {
    if (!editing) return;
    let alive = true;
    const timer = setTimeout(() => {
      fetch(`/api/tops?type=${type}&q=${encodeURIComponent(query)}`)
        .then((res) => (res.ok ? (res.json() as Promise<{ cards: LibraryCard[] }>) : { cards: [] }))
        .then((json) => alive && setResults(json.cards))
        .catch(() => undefined);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [editing, query, type]);

  const move = (i: number, d: -1 | 1) =>
    setPicked((list) => {
      const next = [...list];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tops", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, entryIds: picked.map((c) => c.entryId) }),
      });
      if (!res.ok) throw new Error();
      setEditing(false);
      router.refresh();
    } catch {
      setError("Top non enregistré : réessaie.");
    } finally {
      setBusy(false);
    }
  }

  const small = "rounded px-1.5 text-xs bg-white/10 hover:bg-white/20 disabled:opacity-30";

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="type-titre text-xl font-semibold">Mon top 3</h2>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="text-sm text-white/60 hover:text-white">
            {initial.length > 0 ? "Modifier" : "Choisir"}
          </button>
        )}
      </div>

      {!editing ? (
        initial.length > 0 ? (
          <ol className="flex gap-3">
            {initial.map((card, i) => (
              <li key={card.entryId} className="w-24 sm:w-28">
                <Link href={ficheHref(card.type, card.externalId)} title={card.title}>
                  <Poster card={card} rank={i + 1} />
                </Link>
                <p className="mt-1 truncate text-xs" title={card.title}>
                  {card.title}
                </p>
                {card.rating !== null && <p className="text-xs text-amber-300">★ {starsLabel(card.rating)}</p>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-white/50">
            Tes trois {TYPE_LABELS[type].toLowerCase()} préférés, montrés sur ton profil (le premier à tous les membres, les trois à tes amis).
          </p>
        )
      ) : (
        <div className="space-y-3 rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
          <ol className="space-y-1.5">
            {picked.map((card, i) => (
              <li key={card.entryId} className="flex items-center gap-2 text-sm">
                <span className="w-5 text-center font-bold">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{card.title}</span>
                <button type="button" aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)} className={small}>
                  ↑
                </button>
                <button type="button" aria-label="Descendre" disabled={i === picked.length - 1} onClick={() => move(i, 1)} className={small}>
                  ↓
                </button>
                <button type="button" aria-label="Retirer" onClick={() => setPicked((list) => list.filter((c) => c.entryId !== card.entryId))} className={small}>
                  ✕
                </button>
              </li>
            ))}
            {picked.length === 0 && <li className="text-sm text-white/50">Aucune œuvre choisie.</li>}
          </ol>
          {picked.length < 3 && (
            <div className="space-y-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Chercher dans ta bibliothèque…"
                aria-label="Chercher une œuvre pour ton top"
                className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm outline-none focus:border-white/40"
              />
              <ul className="max-h-60 space-y-1 overflow-y-auto">
                {results
                  .filter((r) => !picked.some((c) => c.entryId === r.entryId))
                  .map((r) => (
                    <li key={r.entryId}>
                      <button
                        type="button"
                        onClick={() => setPicked((list) => (list.length < 3 ? [...list, r] : list))}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-white/10"
                      >
                        <span className="min-w-0 flex-1 truncate">{r.title}</span>
                        {r.rating !== null && <span className="text-xs text-amber-300">★ {starsLabel(r.rating)}</span>}
                        <span className="text-xs text-sky-300">+ Ajouter</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy} onClick={save} className="rounded-lg bg-sky-500 px-3 py-1 text-sm font-medium text-black hover:bg-sky-400 disabled:opacity-50">
              Enregistrer
            </button>
            <button
              type="button"
              onClick={() => {
                setPicked(initial);
                setEditing(false);
                setError(null);
              }}
              className="rounded-lg bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
            >
              Annuler
            </button>
            {error && <span className="text-xs text-red-400">{error}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
