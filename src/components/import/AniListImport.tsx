"use client";

import { useRef, useState } from "react";
import { fetchAniList, type AniListSummary } from "@/lib/import/anilist";
import { postBatch } from "@/lib/import/client";
import { IMPORT_BATCH_SIZE, type ImportItemResult } from "@/lib/import/types";
import { ImportGuide, Ui } from "./ImportGuide";

const RESULT_LABELS: Record<ImportItemResult["status"], string> = {
  imported: "importés",
  updated: "mis à jour",
  ambiguous: "à valider",
  not_found: "introuvables",
  conflict: "en conflit",
  error: "en erreur",
};

/** Import AniList : par pseudo, liste publique lue par l'API d'AniList, puis même import que MyAnimeList. */
export function AniListImport({ disabled }: { disabled: boolean }) {
  const [name, setName] = useState("");
  const [data, setData] = useState<AniListSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<Record<string, ImportItemResult>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const stopRef = useRef(false);
  const busy = disabled || loading || progress !== null;

  async function read(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setData(null);
    setResults({});
    setLoading(true);
    try {
      const summary = await fetchAniList(name);
      if (summary.items.length === 0 && summary.withoutMal.length === 0) throw new Error("Cette liste AniList est vide.");
      setData(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Liste AniList illisible.");
    } finally {
      setLoading(false);
    }
  }

  async function run(items: AniListSummary["items"]) {
    stopRef.current = false;
    const size = IMPORT_BATCH_SIZE.mal;
    setProgress({ done: 0, total: items.length });
    for (let i = 0; i < items.length; i += size) {
      if (stopRef.current) break;
      const batch = await postBatch("mal", items.slice(i, i + size));
      setResults((current) => ({ ...current, ...Object.fromEntries(batch.map((r) => [r.key, r])) }));
      setProgress({ done: Math.min(i + size, items.length), total: items.length });
    }
    setProgress(null);
  }

  const list = Object.values(results);
  const counts = list.reduce<Partial<Record<ImportItemResult["status"], number>>>((c, r) => ({ ...c, [r.status]: (c[r.status] ?? 0) + 1 }), {});
  const errors = list.filter((r) => r.status === "error");

  return (
    <section id="anilist" className="mb-8 scroll-mt-20 rounded-xl border border-white/10 p-5">
      <h2 className="mb-1 text-xl font-semibold">AniList</h2>
      <p className="mb-3 text-sm text-white/60">Animés et mangas. Pas de fichier à télécharger : ton pseudo suffit.</p>
      <ImportGuide
        time="1 minute pour lire ta liste, puis environ 1 minute par centaine d'œuvres pour l'import."
        steps={[
          <>
            Retrouve ton pseudo AniList : c&apos;est celui de l&apos;adresse de ton profil, <code className="rounded bg-white/10 px-1">anilist.co/user/<strong>pseudo</strong></code>.
          </>,
          <>
            Tape-le ci-dessous puis <Ui>Lire ma liste</Ui>. Omnilog lit tes listes animés et mangas directement chez AniList.
          </>,
          <>
            Vérifie le résumé, puis <Ui>Importer</Ui>. Garde l&apos;onglet ouvert jusqu&apos;à la fin.
          </>,
        ]}
        imported="statut (en cours, terminé, en pause, abandonné, à voir / à lire), note, épisodes vus, chapitres et tomes lus, dates de début et de fin."
        notImported="favoris, notes personnelles, listes personnalisées (leurs œuvres sont reprises avec leur statut), œuvres absentes de MyAnimeList (listées à la fin)."
        help={[
          <>« Liste privée » : dans les réglages de ton compte AniList, rends ta liste publique le temps de l&apos;import, puis remets-la privée si tu veux.</>,
          <>« Aucun compte » : vérifie l&apos;orthographe du pseudo (majuscules comprises), sur ton profil AniList.</>,
          <>
            Tu as aussi un export MyAnimeList ? Inutile de faire les deux : ce sont les mêmes fiches, l&apos;un met à jour
            l&apos;autre sans doublon.
          </>,
        ]}
      />
      <form onSubmit={read} className="flex flex-wrap gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ton pseudo AniList"
          aria-label="Pseudo AniList"
          maxLength={30}
          className="w-56 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm outline-none focus:border-white/40"
        />
        <button type="submit" disabled={busy || name.trim().length < 2} className="rounded-lg bg-white/10 px-4 py-1.5 text-sm hover:bg-white/20 disabled:opacity-40">
          {loading ? "Lecture…" : "Lire ma liste"}
        </button>
      </form>
      {error && <p className="mt-3 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}
      {data && (
        <div className="mt-4 space-y-3 text-sm">
          <p className="text-white/80">
            {data.items.filter((i) => i.kind === "anime").length} animés · {data.items.filter((i) => i.kind === "manga").length} mangas ·{" "}
            {data.items.filter((i) => i.status === "in_progress").length} en cours · {data.items.filter((i) => i.score).length} notés
          </p>
          {list.length > 0 && (
            <p className="flex flex-wrap gap-3 text-xs">
              {(Object.entries(counts) as [ImportItemResult["status"], number][]).map(([status, n]) => (
                <span key={status} className="rounded-md bg-white/5 px-2 py-1">
                  {n} {RESULT_LABELS[status]}
                </span>
              ))}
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
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || data.items.length === 0}
              onClick={() => run(data.items)}
              className="rounded-lg bg-white px-4 py-2 font-medium text-black hover:bg-white/90 disabled:opacity-40"
            >
              Importer {data.items.length} œuvres
            </button>
            {errors.length > 0 && !progress && (
              <button
                type="button"
                disabled={busy}
                onClick={() => run(data.items.filter((i) => results[i.key]?.status === "error"))}
                className="rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 disabled:opacity-40"
              >
                Réessayer les {errors.length} erreurs
              </button>
            )}
          </div>
          {data.withoutMal.length > 0 && (
            <details className="text-xs text-white/60">
              <summary className="cursor-pointer">
                {data.withoutMal.length} œuvre{data.withoutMal.length > 1 ? "s" : ""} sans équivalent MyAnimeList (non importée
                {data.withoutMal.length > 1 ? "s" : ""}) : ajoute-les à la main si tu veux.
              </summary>
              <p className="mt-1">{data.withoutMal.join(" · ")}</p>
            </details>
          )}
          {errors.length > 0 && !progress && (
            <ul className="space-y-1 text-xs text-red-300">
              {errors.slice(0, 20).map((r) => (
                <li key={r.key}>
                  {r.label} — {r.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
