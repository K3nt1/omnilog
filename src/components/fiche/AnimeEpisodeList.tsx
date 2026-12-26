"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnimeEpisode } from "@/lib/fiche/anime-episodes";
import { PROGRESS_EVENT } from "../useAction";
import { animeEpisodeHref } from "@/lib/labels";
import { Episode } from "./SeasonList";

type Block = { from: number; to: number | null; label: string | null; source: "tmdb" | "jikan"; watched: number };
type Loaded = { status: "loading" } | { status: "error"; message: string } | { status: "done"; episodes: AnimeEpisode[] };

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/**
 * Épisodes d'un anime (fiche) : blocs repliables (saisons TMDB, ou 100 épisodes), chargés à l'ouverture ; celui de
 * l'épisode en cours est ouvert d'office. Un seul bloc : la liste s'affiche directement.
 */
export function AnimeEpisodeList({
  malId,
  start,
  total,
  entryId,
  currentEpisode,
}: {
  malId: string;
  start: string | null;
  total: number | null;
  entryId: number | null;
  /** Épisode en cours (pour ouvrir son bloc), null si l'anime n'est pas commencé ou est fini. */
  currentEpisode: number | null;
}) {
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [loaded, setLoaded] = useState<Record<number, Loaded>>({});
  const openRef = useRef<Set<number>>(new Set());

  const base = `/api/fiche/anime/${malId}/episodes?${new URLSearchParams({ ...(start ? { debut: start } : {}), ...(total ? { total: String(total) } : {}) })}`;

  const loadBlocks = useCallback(async () => {
    try {
      const res = await fetch(base);
      const json = (await res.json()) as { blocks?: Block[]; error?: string };
      if (!res.ok || !json.blocks) throw new Error(json.error ?? "Épisodes indisponibles.");
      setBlocks(json.blocks);
      return json.blocks;
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Épisodes indisponibles.");
      return null;
    }
  }, [base]);

  const load = useCallback(
    async (from: number) => {
      try {
        const res = await fetch(`${base}&de=${from}`);
        const json = (await res.json()) as { episodes?: AnimeEpisode[]; error?: string };
        if (!res.ok || !json.episodes) throw new Error(json.error ?? "Épisodes indisponibles.");
        setLoaded((l) => ({ ...l, [from]: { status: "done", episodes: json.episodes! } }));
      } catch (e) {
        setLoaded((l) => ({ ...l, [from]: { status: "error", message: e instanceof Error ? e.message : "Épisodes indisponibles." } }));
      }
    },
    [base],
  );

  const show = useCallback(
    (from: number) => {
      const next = new Set(openRef.current).add(from);
      openRef.current = next;
      setOpen(next);
      setLoaded((l) => (l[from] ? l : { ...l, [from]: { status: "loading" } }));
      void load(from);
    },
    [load],
  );

  // Premier chargement : la liste des blocs, puis le bloc de l'épisode en cours (ou l'unique bloc).
  useEffect(() => {
    let alive = true;
    void loadBlocks().then((list) => {
      if (!alive || !list || list.length === 0) return;
      const target =
        list.length === 1
          ? list[0]
          : currentEpisode !== null
            ? list.find((b) => currentEpisode >= b.from && (b.to === null || currentEpisode <= b.to))
            : undefined;
      if (target) show(target.from);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, à l'affichage de la fiche
  }, []);

  // Une action ailleurs sur la page (épisode vu dans le bandeau…) : recompte et recharge les blocs ouverts.
  useEffect(() => {
    const reload = () => {
      void loadBlocks();
      openRef.current.forEach((from) => void load(from));
    };
    window.addEventListener(PROGRESS_EVENT, reload);
    return () => window.removeEventListener(PROGRESS_EVENT, reload);
  }, [load, loadBlocks]);

  function toggle(from: number) {
    if (openRef.current.has(from)) {
      const next = new Set(openRef.current);
      next.delete(from);
      openRef.current = next;
      setOpen(next);
      return;
    }
    show(from);
  }

  if (failed) return <p className="text-sm text-rose-400">{failed}</p>;
  if (!blocks) return <p className="text-sm text-white/60">Chargement des épisodes…</p>;
  if (blocks.length === 0) return <p className="text-sm text-white/60">Aucun épisode connu.</p>;

  const list = (from: number) => {
    const state = loaded[from];
    if (!state || state.status === "loading") return <p className="py-3 text-sm text-white/60">Chargement des épisodes…</p>;
    if (state.status === "error") return <p className="py-3 text-sm text-rose-400">{state.message}</p>;
    if (state.episodes.length === 0) return <p className="py-3 text-sm text-white/60">Aucun épisode connu pour l&apos;instant.</p>;
    return (
      <ul className="divide-y divide-white/10">
        {state.episodes.map((e) => (
          <Episode
            key={`${e.number}-${e.watched?.logId ?? "non-vu"}`}
            season={0}
            code={`Épisode ${e.number}`}
            e={e}
            entryId={entryId}
            onChange={() => undefined}
            href={animeEpisodeHref(malId, e.number)}
          />
        ))}
      </ul>
    );
  };

  const jikanOnly = blocks.every((b) => b.source === "jikan");
  const note = jikanOnly && (
    <p className="text-xs text-white/50">Détail limité (titres et dates de MyAnimeList, via Jikan) : cet anime n&apos;est pas encore relié à TMDB.</p>
  );

  if (blocks.length === 1) {
    return (
      <div className="space-y-2">
        {note}
        <div className="rounded-lg bg-white/5 px-4 ring-1 ring-white/10">{list(blocks[0].from)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {note}
      <ul className="space-y-2">
        {blocks.map((b) => {
          const isOpen = open.has(b.from);
          const count = b.to !== null ? b.to - b.from + 1 : null;
          return (
            <li key={b.from} className="rounded-lg bg-white/5 ring-1 ring-white/10">
              <button
                type="button"
                onClick={() => toggle(b.from)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-white/5"
              >
                <span className="font-medium">
                  <span className={`mr-2 inline-block transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                  {b.label}
                </span>
                <span className="shrink-0 text-white/60">
                  {b.watched > 0 ? `${b.watched} vu${b.watched > 1 ? "s" : ""}${count ? ` sur ${count}` : ""}` : count ? plural(count, "épisode") : "en cours"}
                </span>
              </button>
              {isOpen && <div className="border-t border-white/10 px-4">{list(b.from)}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
