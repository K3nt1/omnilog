"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ficheHref, plannedLabel, statusLabel, TYPE_SLUGS } from "@/lib/labels";
import type { LibraryStatus, MediaType } from "@/lib/types";

interface Item {
  type: MediaType;
  externalId: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
  note: string | null;
  status: LibraryStatus | null;
}

type State = { status: "idle" | "loading" } | { status: "done"; items: Item[] };

/**
 * « Tu pourrais aussi aimer » : 5 œuvres du même type (recommandations de la source ; comics : Workers AI vérifié sur
 * Comic Vine), chargées quand la section approche de l'écran. Celles que tu as déjà montrent leur statut, les autres
 * s'ajoutent d'un clic (« + Watchlist », « + Backlog »…). Rien à proposer : la section ne s'affiche pas.
 */
export function Suggestions({ type, externalId }: { type: MediaType; externalId: string }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const load = () => {
      setState({ status: "loading" });
      fetch(`/api/fiche/${TYPE_SLUGS[type]}/${externalId}/suggestions`)
        .then((res) => (res.ok ? (res.json() as Promise<{ suggestions?: Item[] }>) : { suggestions: [] }))
        .then((json) => {
          if (!cancelled) setState({ status: "done", items: json.suggestions ?? [] });
        })
        .catch(() => {
          if (!cancelled) setState({ status: "done", items: [] });
        });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          load();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [type, externalId]);

  if (state.status === "done" && state.items.length === 0) return null;

  return (
    <section ref={ref}>
      <h2 className="type-titre mb-3 text-xl font-semibold">Tu pourrais aussi aimer</h2>
      <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5">
        {state.status === "done"
          ? state.items.map((item) => (
              <li key={`${item.type}-${item.externalId}`}>
                <SuggestionCard item={item} />
              </li>
            ))
          : Array.from({ length: 5 }, (_, i) => (
              <li key={i} aria-hidden className={i >= 3 ? "hidden sm:block" : undefined}>
                <div className="aspect-[2/3] animate-pulse rounded-lg bg-white/5 ring-1 ring-white/10" />
                <div className="mt-1.5 h-3 w-3/4 animate-pulse rounded bg-white/5" />
              </li>
            ))}
      </ul>
      {type === "comic" && state.status === "done" && <p className="mt-3 text-xs text-white/40">Suggestions de Workers AI, vérifiées sur Comic Vine.</p>}
    </section>
  );
}

function SuggestionCard({ item }: { item: Item }) {
  const [status, setStatus] = useState<LibraryStatus | null>(item.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function add() {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/api/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: item.type, externalId: item.externalId, status: "planned" }),
      });
      if (!res.ok) throw new Error();
      setStatus("planned");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col" title={item.title}>
      <Link href={ficheHref(item.type, item.externalId)} className="group block">
        <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-white/5 ring-1 ring-white/10 transition group-hover:ring-white/40">
          {item.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center p-2 text-center text-xs text-white/50">{item.title}</div>
          )}
          {status && (
            <div className="absolute inset-x-0 bottom-0 p-1.5 text-[11px]">
              <span className="rounded bg-emerald-600/90 px-1.5 py-0.5">✓ {statusLabel(status, item.type)}</span>
            </div>
          )}
        </div>
        <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-tight group-hover:underline">{item.title}</p>
      </Link>
      <p className="line-clamp-2 text-xs text-white/50">{[item.year, item.note ? `Arc : ${item.note}` : null].filter(Boolean).join(" · ")}</p>
      {!status && (
        <button
          type="button"
          onClick={add}
          disabled={busy}
          className="mt-1.5 self-start rounded-md bg-white/10 px-2 py-1 text-xs hover:bg-white/20 disabled:opacity-50"
        >
          {busy ? "Ajout…" : error ? "Réessayer" : `+ ${plannedLabel(item.type)}`}
        </button>
      )}
    </div>
  );
}
