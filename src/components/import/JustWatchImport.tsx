"use client";

import { useMemo, useRef, useState } from "react";
import { postBatch } from "@/lib/import/client";
import { parseJustWatchExport, type JustWatchSummary } from "@/lib/import/justwatch-parse";
import { IMPORT_BATCH_SIZE, type ImportItemResult, type LetterboxdFilm } from "@/lib/import/types";
import { ImportGuide, Ext, Ui } from "./ImportGuide";
import { applyPick, TmdbReviewItem, type TmdbPick } from "./TmdbReviewItem";

const RESULT_LABELS: Record<ImportItemResult["status"], string> = {
  imported: "importés",
  updated: "mis à jour",
  ambiguous: "à valider",
  not_found: "introuvables",
  conflict: "en conflit",
  error: "en erreur",
};
const PENDING: ImportItemResult["status"][] = ["ambiguous", "not_found", "conflict"];

/** Import JustWatch : un script relève la watchlist, les vus et les « J'aime » sur justwatch.com, puis son fichier est importé ici. */
export function JustWatchImport({ disabled }: { disabled: boolean }) {
  const [data, setData] = useState<JustWatchSummary | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ImportItemResult>>({});
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const stopRef = useRef(false);
  const busy = disabled || progress !== null;
  const byKey = useMemo(() => new Map((data?.films ?? []).map((f) => [f.key, f])), [data]);

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(await (await fetch("/justwatch-export.js")).text());
      setCopied("Script copié.");
    } catch {
      setCopied("Copie impossible : ouvre le script avec le lien et copie-le à la main.");
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setParseError(null);
    setResults({});
    try {
      const summary = parseJustWatchExport(await file.text());
      if (summary.films.length === 0) throw new Error("Aucun titre dans ce fichier : as-tu ajouté au moins un onglet ?");
      setData(summary);
    } catch (e) {
      setData(null);
      setParseError(e instanceof Error ? e.message : "Fichier JustWatch illisible.");
    }
  }

  const record = (batch: ImportItemResult[]) => setResults((current) => ({ ...current, ...Object.fromEntries(batch.map((r) => [r.key, r])) }));

  async function run(items: LetterboxdFilm[]) {
    stopRef.current = false;
    const size = IMPORT_BATCH_SIZE.justwatch;
    setProgress({ done: 0, total: items.length });
    for (let i = 0; i < items.length; i += size) {
      if (stopRef.current) break;
      record(await postBatch("justwatch", items.slice(i, i + size)));
      setProgress({ done: Math.min(i + size, items.length), total: items.length });
    }
    setProgress(null);
  }

  async function resolve(film: LetterboxdFilm, pick: TmdbPick) {
    const [result] = await postBatch("justwatch", [applyPick(film, pick)]);
    record([result]);
  }

  const list = Object.values(results);
  const counts = list.reduce<Partial<Record<ImportItemResult["status"], number>>>((c, r) => ({ ...c, [r.status]: (c[r.status] ?? 0) + 1 }), {});
  const errors = list.filter((r) => r.status === "error");
  const toReview = list.filter((r) => PENDING.includes(r.status) && !ignored.has(r.key));

  return (
    <section id="justwatch" className="mb-8 scroll-mt-20 rounded-xl border border-white/10 p-5">
      <h2 className="mb-1 text-xl font-semibold">JustWatch</h2>
      <p className="mb-3 text-sm text-white/60">
        Films et séries. JustWatch n&apos;a pas d&apos;export : un petit script relève tes listes sur la page JustWatch, dans ton
        navigateur, puis télécharge un fichier à importer ici. Il ne fait que lire la page : rien n&apos;est envoyé ailleurs ni
        modifié sur JustWatch.
      </p>
      <ImportGuide
        time="5 minutes pour relever tes listes, puis environ 2 minutes par centaine de titres pour l'import. À faire sur un ordinateur (pas sur téléphone)."
        steps={[
          <>
            <button type="button" onClick={copyScript} className="rounded-md bg-white/10 px-2 py-0.5 hover:bg-white/20">
              Copier le script
            </button>{" "}
            {copied && <span className="text-xs text-white/60">{copied}</span>}{" "}
            <a href="/justwatch-export.js" target="_blank" rel="noreferrer" className="text-xs text-sky-300 hover:underline">
              (voir le script)
            </a>
          </>,
          <>
            Ouvre <Ext href="https://www.justwatch.com">justwatch.com</Ext> en étant connecté, puis clique sur <Ui>Watchlist</Ui> en
            haut du site : tu arrives sur tes listes, avec les onglets <Ui>Watchlist</Ui>, <Ui>Vu</Ui> et <Ui>J&apos;aime</Ui>. Laisse
            le filtre sur <Ui>Tout</Ui> (films et séries).
          </>,
          <>
            Ouvre la console du navigateur : <kbd className="rounded bg-white/10 px-1">F12</kbd> (sur Mac{" "}
            <kbd className="rounded bg-white/10 px-1">⌥ ⌘ I</kbd>), onglet <Ui>Console</Ui>. Colle le script et valide avec Entrée. Si
            Chrome refuse le collage, tape d&apos;abord <code className="rounded bg-white/10 px-1">allow pasting</code> puis Entrée, et
            recolle.
          </>,
          <>
            Un panneau « Omnilog » apparaît en bas à droite de la page. Ouvre l&apos;onglet <Ui>Watchlist</Ui> puis clique sur{" "}
            <Ui>Ajouter cet onglet</Ui> : la page défile toute seule jusqu&apos;en bas pour charger tous les titres.
          </>,
          <>
            Fais de même avec l&apos;onglet <Ui>Vu</Ui>, puis <Ui>J&apos;aime</Ui>, sans recharger la page (le panneau garde ce qui
            est déjà relevé).
          </>,
          <>
            Clique sur <Ui>Télécharger le fichier</Ui> : <code className="rounded bg-white/10 px-1">justwatch-….json</code> arrive dans
            tes téléchargements. Choisis-le ci-dessous, vérifie le résumé, puis <Ui>Importer</Ui>.
          </>,
        ]}
        imported="watchlist (à voir), vus, « J'aime » (vu + favori ❤), films et séries. Les animes (séries et films d'animation japonais) sont rangés dans Animes, d'après MyAnimeList : une série vue y crée toutes ses saisons, une série à voir seulement la première."
        notImported="« Je n'aime pas », épisodes vus un par un, plateformes et listes personnalisées."
        help={[
          <>
            Le panneau n&apos;apparaît pas : vérifie que tu as collé tout le script sur une page justwatch.com, puis réessaie. Il
            reste ouvert tant que tu ne recharges pas la page.
          </>,
          <>
            Le compte de titres ne correspond pas : refais <Ui>Ajouter cet onglet</Ui> sur l&apos;onglet concerné, rien n&apos;est
            compté deux fois.
          </>,
          <>
            Quelques titres « à valider » : JustWatch ne donne que le titre et l&apos;année ; choisis la bonne fiche dans la liste
            proposée, colle un lien themoviedb.org, ou ignore le titre.
          </>,
          <>Tu peux relancer l&apos;import plus tard avec un nouveau fichier : rien n&apos;est créé en double.</>,
        ]}
      />
      <input
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={(e) => onFile(e.target.files?.[0])}
        className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-white"
      />
      {parseError && <p className="mt-3 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-300">{parseError}</p>}
      {data && (
        <div className="mt-4 space-y-3 text-sm">
          <p className="text-white/80">
            {data.counts.movies} films · {data.counts.shows} séries · {data.counts.watchlist} à voir · {data.counts.seen} vus ·{" "}
            {data.counts.liked} ❤
          </p>
          {list.length > 0 && (
            <p className="flex flex-wrap gap-3 text-xs">
              {(Object.entries(counts) as [ImportItemResult["status"], number][]).map(([status, n]) => (
                <span key={status} className="rounded-md bg-white/5 px-2 py-1">
                  {n} {RESULT_LABELS[status]}
                </span>
              ))}
              {list.some((r) => r.animeEntries) && (
                <span className="rounded-md bg-violet-500/15 px-2 py-1 text-violet-200">
                  dont {list.filter((r) => r.animeEntries).length} rangés dans Animes
                </span>
              )}
            </p>
          )}
          {progress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span>
                  Import : {progress.done} / {progress.total}
                </span>
                <button type="button" onClick={() => (stopRef.current = true)} className="rounded-md bg-white/10 px-2 py-0.5 hover:bg-white/20">
                  Arrêter après ce paquet
                </button>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full bg-emerald-400 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
              <p className="text-xs text-white/50">Garde cet onglet ouvert pendant l&apos;import.</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => run(data.films)}
              className="rounded-lg bg-white px-4 py-2 font-medium text-black hover:bg-white/90 disabled:opacity-40"
            >
              Importer {data.films.length} titres
            </button>
            {errors.length > 0 && !progress && (
              <button
                type="button"
                disabled={busy}
                onClick={() => run(data.films.filter((f) => results[f.key]?.status === "error"))}
                className="rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 disabled:opacity-40"
              >
                Réessayer les {errors.length} erreurs
              </button>
            )}
          </div>
          {errors.length > 0 && !progress && (
            <ul className="space-y-1 text-xs text-red-300">
              {errors.slice(0, 20).map((r) => (
                <li key={r.key}>
                  {r.label} — {r.message}
                </li>
              ))}
            </ul>
          )}
          {toReview.length > 0 && (
            <div className="pt-2">
              <h3 className="mb-1 font-semibold">À valider ({toReview.length})</h3>
              <ul className="space-y-4">
                {toReview.map((r) => {
                  const film = byKey.get(r.key);
                  if (!film) return null;
                  return (
                    <TmdbReviewItem
                      key={r.key}
                      result={r}
                      film={film}
                      conflictLabel={r.conflictWith}
                      disabled={busy}
                      onPick={(pick) => resolve(film, pick)}
                      onIgnore={() => setIgnored((s) => new Set(s).add(r.key))}
                    />
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
