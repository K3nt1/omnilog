"use client";

import { useEffect, useState } from "react";
import type { AnimeCandidate } from "@/lib/import/ranger-animes";

type Outcome = { entryId: number; ok: boolean; title?: string; entries?: number; message?: string };
const STATUS: Record<string, string> = {
  planned: "à voir",
  in_progress: "en cours",
  on_hold: "en pause",
  completed: "terminé",
  dropped: "abandonné",
};
const BATCH = 5;

/**
 * « Ranger mes animes » : tes séries et films TMDB qui sont des animes (L'Attaque des Titans importée de JustWatch…),
 * déplacés dans Animes. Ne s'affiche que s'il y en a.
 */
export function RangerAnimes() {
  const [list, setList] = useState<AnimeCandidate[] | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/import/animes")
      .then((res) => res.json() as Promise<{ candidates?: AnimeCandidate[] }>)
      .then((json) => {
        if (!alive || !json.candidates) return;
        setList(json.candidates);
        setChosen(new Set(json.candidates.map((c) => c.entryId)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!list || (list.length === 0 && outcomes.length === 0)) return null;

  async function move() {
    const ids = list!.filter((c) => chosen.has(c.entryId)).map((c) => c.entryId);
    setError(null);
    setProgress({ done: 0, total: ids.length });
    const done: Outcome[] = [];
    for (let i = 0; i < ids.length; i += BATCH) {
      try {
        const res = await fetch("/api/import/animes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entryIds: ids.slice(i, i + BATCH) }),
        });
        const json = (await res.json()) as { results?: Outcome[]; error?: string };
        if (!res.ok || !json.results) throw new Error(json.error ?? "Déplacement impossible.");
        done.push(...json.results);
        setOutcomes([...done]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Déplacement impossible.");
        break;
      }
      setProgress({ done: Math.min(i + BATCH, ids.length), total: ids.length });
    }
    setProgress(null);
    const moved = new Set(done.filter((o) => o.ok).map((o) => o.entryId));
    setList((l) => (l ?? []).filter((c) => !moved.has(c.entryId)));
  }

  const toggle = (id: number) =>
    setChosen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const count = list.filter((c) => chosen.has(c.entryId)).length;
  const moved = outcomes.filter((o) => o.ok);
  const failed = outcomes.filter((o) => !o.ok);

  return (
    <section id="ranger-animes" className="mb-8 scroll-mt-20 rounded-xl border border-violet-400/30 bg-violet-500/5 p-5">
      <h2 className="mb-1 text-xl font-semibold">Ranger mes animes</h2>
      {list.length > 0 && (
        <>
          <p className="mb-3 text-sm text-white/70">
            Ces séries et films de ta bibliothèque sont des animes. Déplace-les dans Animes : chaque saison devient son entrée
            MyAnimeList, avec ton statut, ta note, ta critique, ton ❤ et ton journal (épisodes renumérotés comme sur MyAnimeList).
            L&apos;ancienne entrée est supprimée.
          </p>
          <ul className="mb-3 grid gap-2 sm:grid-cols-2">
            {list.map((c) => (
              <li key={c.entryId}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-white/5 p-2 hover:bg-white/10">
                  <input type="checkbox" checked={chosen.has(c.entryId)} onChange={() => toggle(c.entryId)} disabled={progress !== null} className="accent-violet-400" />
                  <span className="h-12 w-8 shrink-0 overflow-hidden rounded bg-white/5">
                    {c.posterUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block truncate font-medium">{c.title}</span>
                    <span className="text-xs text-white/50">
                      {[c.type === "tv" ? "Série" : "Film", c.year, STATUS[c.status] ?? c.status, c.malCount > 1 ? `${c.malCount} entrées MyAnimeList` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={progress !== null || count === 0}
              onClick={move}
              className="rounded-lg bg-violet-300 px-4 py-2 font-medium text-black hover:bg-violet-200 disabled:opacity-40"
            >
              {progress ? `Déplacement… ${progress.done} / ${progress.total}` : `Déplacer ${count} dans Animes`}
            </button>
            <span className="text-xs text-white/50">Une série à voir ne donne que sa première saison ; une série vue, toutes ses saisons.</span>
          </div>
        </>
      )}
      {moved.length > 0 && (
        <p className="mt-3 text-sm text-emerald-300">
          ✓ {moved.length} déplacé{moved.length > 1 ? "s" : ""} dans Animes ({moved.reduce((n, o) => n + (o.entries ?? 0), 0)} entrées).
        </p>
      )}
      {failed.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-rose-300">
          {failed.map((o) => (
            <li key={o.entryId}>
              {list.find((c) => c.entryId === o.entryId)?.title ?? `Entrée ${o.entryId}`} — {o.message}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-sm text-rose-300">{error}</p>}
    </section>
  );
}
