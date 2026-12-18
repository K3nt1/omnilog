"use client";

import Link from "next/link";
import { PageHero, ReseauPage } from "@/components/ambiance/Reseau";
import { useMemo, useRef, useState } from "react";
import { buildLetterboxdFilms, type LetterboxdSummary } from "@/lib/import/letterboxd-parse";
import { parseMalXml } from "@/lib/import/mal-parse";
import {
  IMPORT_BATCH_SIZE,
  IMPORT_CHECK_CHUNK,
  IMPORT_BACKFILL_CHUNK,
  letterboxdLinkKey,
  type ImportCheckResponse,
  type ImportItemResult,
  type LetterboxdFilm,
  type MalImportItem,
} from "@/lib/import/types";
import { letterboxdAddedDate } from "@/lib/import/added-date";
import { postBatch, postJson } from "@/lib/import/client";
import { readZipTextFiles } from "@/lib/import/unzip";
import { BackloggdImport } from "@/components/import/BackloggdImport";
import { LocgImport } from "@/components/import/LocgImport";
import { applyPick, TmdbReviewItem, type TmdbPick } from "@/components/import/TmdbReviewItem";
import { RangerAnimes } from "@/components/import/RangerAnimes";
import { AniListImport } from "@/components/import/AniListImport";
import { Ext, ImportGuide, Ui } from "@/components/import/ImportGuide";
import { JustWatchImport } from "@/components/import/JustWatchImport";
import { WelcomeBanner } from "@/components/import/WelcomeBanner";

type Source = "mal" | "letterboxd";
type ResultMap = Record<string, ImportItemResult>;
interface Validated {
  film: LetterboxdFilm;
  result: ImportItemResult;
  previous: ImportItemResult | undefined;
}

const STATUS_LABELS: Record<ImportItemResult["status"], string> = {
  imported: "importés",
  updated: "mis à jour",
  ambiguous: "à valider",
  not_found: "introuvables",
  conflict: "en conflit",
  error: "en erreur",
};

const PENDING: ImportItemResult["status"][] = ["ambiguous", "not_found", "conflict"];

/** Décompresse un .gz dans le navigateur (export MAL parfois compressé). */
async function readMaybeGzip(file: File): Promise<string> {
  if (!file.name.endsWith(".gz")) return file.text();
  const stream = file.stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

const filmLabel = (film: LetterboxdFilm) => (film.year ? `${film.name} (${film.year})` : film.name);

export default function ImportPage() {
  const [mal, setMal] = useState<MalImportItem[] | null>(null);
  const [lb, setLb] = useState<LetterboxdSummary | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [results, setResults] = useState<ResultMap>({});
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [validated, setValidated] = useState<Validated[]>([]);
  const [progress, setProgress] = useState<{ source: Source; done: number; total: number } | null>(null);
  const [check, setCheck] = useState<{ running: boolean; message: string | null }>({ running: false, message: null });
  const [dates, setDates] = useState<{ running: boolean; message: string | null }>({ running: false, message: null });
  const stopRef = useRef(false);

  const filmsByKey = useMemo(() => new Map((lb?.films ?? []).map((f) => [f.key, f])), [lb]);
  const filmsByLinkKey = useMemo(() => new Map((lb?.films ?? []).map((f) => [letterboxdLinkKey(f), f])), [lb]);
  const running = progress !== null || check.running || dates.running;

  function record(batch: ImportItemResult[]) {
    setResults((current) => {
      const next = { ...current };
      for (const r of batch) next[r.key] = r;
      return next;
    });
  }

  async function onMalFiles(files: FileList | null) {
    if (!files?.length) return;
    setParseError(null);
    try {
      const all: MalImportItem[] = [];
      for (const file of Array.from(files)) all.push(...parseMalXml(await readMaybeGzip(file)).items);
      if (all.length === 0) throw new Error("Aucune entrée trouvée : est-ce bien un export XML de MyAnimeList ?");
      setMal(all);
    } catch (e) {
      setParseError(e instanceof Error ? e.message : "Fichier MAL illisible.");
    }
  }

  async function onLetterboxdZip(file: File | undefined) {
    if (!file) return;
    setParseError(null);
    try {
      const csvFiles = await readZipTextFiles(await file.arrayBuffer(), (path) => path.endsWith(".csv"));
      const summary = buildLetterboxdFilms(csvFiles);
      if (summary.films.length === 0) throw new Error("Aucun film trouvé : est-ce bien le ZIP d'export Letterboxd ?");
      setLb(summary);
    } catch (e) {
      setParseError(e instanceof Error ? e.message : "ZIP Letterboxd illisible.");
    }
  }

  async function runImport(source: Source, items: MalImportItem[] | LetterboxdFilm[]) {
    stopRef.current = false;
    const size = IMPORT_BATCH_SIZE[source];
    setProgress({ source, done: 0, total: items.length });
    for (let i = 0; i < items.length; i += size) {
      if (stopRef.current) break;
      const batch = items.slice(i, i + size) as MalImportItem[] | LetterboxdFilm[];
      record(await postBatch(source, batch));
      setProgress({ source, done: Math.min(i + size, items.length), total: items.length });
    }
    setProgress(null);
  }

  /** Choix manuel dans l'écran de validation. */
  async function resolveFilm(film: LetterboxdFilm, pick: TmdbPick) {
    const previous = results[film.key];
    const [result] = await postBatch("letterboxd", [applyPick(film, pick)]);
    record([result]);
    if (result.status === "imported" || result.status === "updated") {
      setValidated((v) => [{ film, result, previous }, ...v.filter((x) => x.film.key !== film.key)]);
    }
  }

  /** Annule un choix manuel : l'entrée revient dans la liste « à valider ». */
  async function undo(item: Validated) {
    try {
      await postJson("/api/import/undo", {
        source: "letterboxd",
        key: letterboxdLinkKey(item.film),
        refs: [...item.film.watches.map((w) => w.ref), `${letterboxdLinkKey(item.film)}#vu`],
      });
      record([
        item.previous && PENDING.includes(item.previous.status)
          ? item.previous
          : { key: item.film.key, label: filmLabel(item.film), status: "not_found", message: "Correspondance annulée" },
      ]);
      setValidated((v) => v.filter((x) => x.film.key !== item.film.key));
    } catch (e) {
      alert(e instanceof Error ? e.message : "Annulation impossible.");
    }
  }

  /** Compare l'export à la base : liste les films Letterboxd sans correspondance. */
  async function checkMissing() {
    if (!lb) return;
    setCheck({ running: true, message: null });
    try {
      const keys = lb.films.map(letterboxdLinkKey);
      const missing: string[] = [];
      for (let i = 0; i < keys.length; i += IMPORT_CHECK_CHUNK) {
        const res = await postJson<ImportCheckResponse>("/api/import/check", {
          source: "letterboxd",
          keys: keys.slice(i, i + IMPORT_CHECK_CHUNK),
        });
        missing.push(...res.missing);
      }
      const films = missing.flatMap((k) => filmsByLinkKey.get(k) ?? []);
      record(
        films
          .filter((f) => !PENDING.includes(results[f.key]?.status))
          .map((f) => ({ key: f.key, label: filmLabel(f), status: "not_found" as const, message: "Absent de la bibliothèque" })),
      );
      const watched = films.filter((f) => f.status === "completed").length;
      const skipped = films.filter((f) => ignored.has(f.key)).length;
      setCheck({
        running: false,
        message:
          films.length === 0
            ? "Tout est là : chaque film de l'export a une correspondance."
            : `${films.length} films manquants (${watched} vus, ${films.length - watched} en watchlist)` +
              (skipped > 0 ? `, dont ${skipped} que tu as ignorés.` : ".") +
              " Ils sont listés ci-dessous.",
      });
    } catch (e) {
      setCheck({ running: false, message: e instanceof Error ? e.message : "Vérification impossible." });
    }
  }

  /**
   * Complète un import fait avant la v0.4.0, sans tout réimporter : vraie date d'ajout Letterboxd
   * (avant, c'était la date de l'import) et nom de chaque épisode vu pour les séries.
   */
  async function completeImport() {
    if (!lb) return;
    setDates({ running: true, message: null });
    const items = lb.films.map((f) => ({
      key: letterboxdLinkKey(f),
      addedDate: letterboxdAddedDate(f),
      name: f.name,
      refs: f.watches.map((w) => w.ref).slice(0, 50),
      watched: f.status === "completed",
    }));
    const done = { dates: 0, episodes: 0, removed: 0 };
    try {
      for (let i = 0; i < items.length; i += IMPORT_BACKFILL_CHUNK) {
        const res = await postJson<{ dates: number; episodes: number; removed: number }>("/api/import/backfill", {
          source: "letterboxd",
          items: items.slice(i, i + IMPORT_BACKFILL_CHUNK),
        });
        done.dates += res.dates;
        done.episodes += res.episodes;
        done.removed += res.removed;
        setDates({ running: true, message: `${Math.min(i + IMPORT_BACKFILL_CHUNK, items.length)} / ${items.length}…` });
      }
      setDates({
        running: false,
        message:
          `Terminé : ${done.dates} dates d'ajout corrigées, ${done.episodes} épisodes complétés` +
          (done.removed > 0 ? `, ${done.removed} visionnages d'épisodes non vus retirés` : "") +
          " (le reste était déjà bon).",
      });
    } catch (e) {
      setDates({
        running: false,
        message: `Arrêté après ${done.dates} dates et ${done.episodes} épisodes : ${e instanceof Error ? e.message : "erreur"}. Tu peux relancer, rien ne sera compté deux fois.`,
      });
    }
  }

  const sourceResults = (source: Source) =>
    Object.values(results).filter((r) => r.key.startsWith(source === "mal" ? "mal:" : "lb:"));

  const counts = (source: Source) => {
    const c: Partial<Record<ImportItemResult["status"], number>> = {};
    for (const r of sourceResults(source)) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  };

  const toReview = sourceResults("letterboxd").filter((r) => PENDING.includes(r.status) && !ignored.has(r.key));
  const errors = (source: Source) => sourceResults(source).filter((r) => r.status === "error");

  return (
    <ReseauPage>
      <PageHero title="Importer mes listes">
        Les fichiers sont lus dans ton navigateur, puis envoyés par petits paquets. Tu peux relancer un import à tout moment : rien
        n&apos;est créé en double, les entrées existantes sont mises à jour. Les imports se font plus facilement sur un ordinateur.
      </PageHero>
      <WelcomeBanner />
      <nav aria-label="Par où commencer" className="monter mb-8 rounded-[14px] border border-white/15 bg-black/85 p-5 text-sm">
        <p className="mb-2 font-semibold">Par où commencer ? Choisis le site où sont tes listes :</p>
        <ul className="grid gap-1 sm:grid-cols-2">
          <li>🎬 Films (et séries) : <a href="#letterboxd" className="text-sky-300 hover:underline">Letterboxd</a> · <a href="#justwatch" className="text-sky-300 hover:underline">JustWatch</a></li>
          <li>📺 Séries : <a href="#justwatch" className="text-sky-300 hover:underline">JustWatch</a> · <a href="#letterboxd" className="text-sky-300 hover:underline">Letterboxd</a></li>
          <li>🍥 Animés et 📚 mangas : <a href="#myanimelist" className="text-sky-300 hover:underline">MyAnimeList</a> · <a href="#anilist" className="text-sky-300 hover:underline">AniList</a></li>
          <li>🎮 Jeux : <a href="#backloggd" className="text-sky-300 hover:underline">Backloggd</a></li>
          <li>🦸 Comics : <a href="#locg" className="text-sky-300 hover:underline">League of Comic Geeks</a></li>
          <li>✏️ Ailleurs ? Ajoute une œuvre depuis la <Link href="/recherche" className="text-sky-300 hover:underline">recherche</Link>.</li>
        </ul>
      </nav>

      <RangerAnimes />

      {parseError && <p className="mb-6 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-300">{parseError}</p>}

      {progress && (
        <div className="sticky top-0 z-10 mb-6 rounded-xl border border-white/10 bg-neutral-900 p-4">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span>
              Import {progress.source === "mal" ? "MyAnimeList" : "Letterboxd"} : {progress.done} / {progress.total}
            </span>
            <button
              type="button"
              onClick={() => (stopRef.current = true)}
              className="rounded-md bg-white/10 px-3 py-1 hover:bg-white/20"
            >
              Arrêter après ce paquet
            </button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-emerald-400 transition-all"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-white/50">Garde cet onglet ouvert pendant l&apos;import.</p>
        </div>
      )}

      {/* ---------- MyAnimeList ---------- */}
      <section id="myanimelist" className="mb-8 scroll-mt-20 rounded-xl border border-white/10 p-5">
        <h2 className="mb-1 text-xl font-semibold">MyAnimeList</h2>
        <p className="mb-3 text-sm text-white/60">Animés et mangas : les exports XML de tes deux listes (.xml ou .xml.gz).</p>
        <ImportGuide
          time="3 minutes pour les deux exports, puis environ 1 minute par centaine d'œuvres pour l'import."
          steps={[
            <>
              Sur <Ext href="https://myanimelist.net">myanimelist.net</Ext>, connecté, ouvre la page d&apos;export :{" "}
              <Ext href="https://myanimelist.net/panel.php?go=export">myanimelist.net/panel.php?go=export</Ext>.
            </>,
            <>
              Choisis <Ui>Anime List</Ui> puis lance l&apos;export : un fichier <code className="rounded bg-white/10 px-1">animelist_….xml.gz</code>{" "}
              se télécharge (si MyAnimeList affiche un lien, clique dessus pour le télécharger).
            </>,
            <>
              Recommence avec <Ui>Manga List</Ui> : <code className="rounded bg-white/10 px-1">mangalist_….xml.gz</code>.
            </>,
            <>
              Choisis les deux fichiers ci-dessous (ensemble, ou l&apos;un après l&apos;autre), <strong>sans les décompresser</strong>, puis{" "}
              <Ui>Importer</Ui>.
            </>,
          ]}
          imported="statut (en cours, terminé, en pause, abandonné, à voir / à lire), note, épisodes vus, chapitres et tomes lus, dates de début et de fin."
          notImported="date d'ajout, tags et commentaires MyAnimeList."
          help={[
            <>Le fichier s&apos;ouvre au lieu de se télécharger : fais un clic droit sur le lien → « Enregistrer sous ».</>,
            <>Tes listes sont sur AniList ? Utilise plutôt l&apos;import AniList, juste en dessous : ton pseudo suffit.</>,
          ]}
        />
        <input
          type="file"
          multiple
          accept=".xml,.gz"
          disabled={running}
          onChange={(e) => onMalFiles(e.target.files)}
          className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-white"
        />
        {mal && (
          <div className="mt-4 space-y-3 text-sm">
            <p className="text-white/80">
              {mal.filter((i) => i.kind === "anime").length} animes · {mal.filter((i) => i.kind === "manga").length}{" "}
              mangas · {mal.filter((i) => i.status === "in_progress").length} en cours ·{" "}
              {mal.filter((i) => i.score).length} notés
            </p>
            <Counts counts={counts("mal")} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={running}
                onClick={() => runImport("mal", mal)}
                className="rounded-lg bg-white px-4 py-2 font-medium text-black hover:bg-white/90 disabled:opacity-40"
              >
                Importer {mal.length} œuvres
              </button>
              {errors("mal").length > 0 && (
                <button
                  type="button"
                  disabled={running}
                  onClick={() => runImport("mal", mal.filter((i) => results[i.key]?.status === "error"))}
                  className="rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 disabled:opacity-40"
                >
                  Réessayer les {errors("mal").length} erreurs
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ---------- AniList ---------- */}
      <AniListImport disabled={running} />

      {/* ---------- Letterboxd ---------- */}
      <section id="letterboxd" className="mb-8 scroll-mt-20 rounded-xl border border-white/10 p-5">
        <h2 className="mb-1 text-xl font-semibold">Letterboxd</h2>
        <p className="mb-3 text-sm text-white/60">Films (et séries notées sur Letterboxd) : le fichier ZIP de l&apos;export de tes données.</p>
        <ImportGuide
          time="2 minutes pour l'export ; l'import prend ensuite 15 à 25 minutes pour un millier de films (il continue tant que l'onglet reste ouvert)."
          steps={[
            <>
              Sur <Ext href="https://letterboxd.com">letterboxd.com</Ext> (sur ordinateur : l&apos;application ne fait pas l&apos;export),
              connecté, survole ton pseudo en haut puis <Ui>Settings</Ui>.
            </>,
            <>
              Onglet <Ui>Data</Ui> (ou directement <Ext href="https://letterboxd.com/settings/data/">letterboxd.com/settings/data</Ext>),
              puis <Ui>Export your data</Ui> : un fichier <code className="rounded bg-white/10 px-1">letterboxd-….zip</code> se télécharge.
            </>,
            <>
              Choisis ce ZIP ci-dessous, <strong>sans le décompresser</strong>, vérifie le résumé, puis <Ui>Importer</Ui>.
            </>,
            <>
              À la fin, quelques films peuvent être « à valider » (homonymes, titres différents) : choisis la bonne fiche, ou ignore-les.
            </>,
          ]}
          imported="films vus et watchlist, notes, critiques, journal daté (revisionnages compris), tags, ❤, date d'ajout. Les films d'animation japonais (Your Name, les Ghibli…) sont rangés dans Animes, d'après MyAnimeList."
          notImported="listes personnalisées, likes de critiques, abonnements."
          help={[
            <>Pas d&apos;onglet Data : tu es sur l&apos;application ; ouvre le site letterboxd.com dans un navigateur.</>,
            <>L&apos;import s&apos;est arrêté (onglet fermé, connexion perdue) : relance-le avec le même fichier, il reprend sans doublon.</>,
            <>
              Un film n&apos;est pas trouvé : colle son lien themoviedb.org dans le champ de recherche de l&apos;écran « À valider ».
            </>,
          ]}
        />
        <input
          type="file"
          accept=".zip"
          disabled={running}
          onChange={(e) => onLetterboxdZip(e.target.files?.[0])}
          className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-white"
        />
        {lb && (
          <div className="mt-4 space-y-3 text-sm">
            <p className="text-white/80">
              {lb.counts.watched} vus · {lb.counts.watchlist} en watchlist · {lb.counts.diary} visionnages datés ·{" "}
              {lb.counts.reviews} critiques · {lb.counts.liked} ♥
              {lb.counts.orphans > 0 && ` · ${lb.counts.orphans} entrées sans fiche Letterboxd`}
            </p>
            <p className="text-xs text-white/50">
              Environ {Math.ceil(lb.films.length / IMPORT_BATCH_SIZE.letterboxd)} paquets : compte 15 à 25 minutes la
              première fois. Les films déjà reconnus sont ensuite retrouvés instantanément.
            </p>
            <Counts counts={counts("letterboxd")} anime={sourceResults("letterboxd").filter((r) => r.animeEntries).length} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={running}
                onClick={() => runImport("letterboxd", lb.films)}
                className="rounded-lg bg-white px-4 py-2 font-medium text-black hover:bg-white/90 disabled:opacity-40"
              >
                Importer {lb.films.length} films
              </button>
              {errors("letterboxd").length > 0 && (
                <button
                  type="button"
                  disabled={running}
                  onClick={() => runImport("letterboxd", lb.films.filter((f) => results[f.key]?.status === "error"))}
                  className="rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 disabled:opacity-40"
                >
                  Réessayer les {errors("letterboxd").length} erreurs
                </button>
              )}
              <button
                type="button"
                disabled={running}
                onClick={checkMissing}
                className="rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 disabled:opacity-40"
              >
                {check.running ? "Vérification…" : "Vérifier les films manquants"}
              </button>
              <button
                type="button"
                disabled={running}
                onClick={completeImport}
                title="Pour un import fait avant la v0.4.0 : remet la date d'ajout Letterboxd et le nom des épisodes de séries, sans tout réimporter."
                className="rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 disabled:opacity-40"
              >
                {dates.running ? "Complétion…" : "Compléter l'import existant"}
              </button>
            </div>
            {check.message && <p className="rounded-lg bg-white/5 px-3 py-2 text-white/80">{check.message}</p>}
            {dates.message && <p className="rounded-lg bg-white/5 px-3 py-2 text-white/80">{dates.message}</p>}
          </div>
        )}
      </section>

      {/* ---------- JustWatch ---------- */}
      <JustWatchImport disabled={running} />

      {/* ---------- League of Comic Geeks ---------- */}
      <LocgImport disabled={running} />

      {/* ---------- Backloggd ---------- */}
      <BackloggdImport disabled={running} />

      {/* ---------- Validation ---------- */}
      {toReview.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-xl font-semibold">À valider ({toReview.length})</h2>
          <p className="mb-4 text-sm text-white/60">
            Clique sur la bonne fiche (film ou série), cherche autrement — tu peux aussi coller un lien
            themoviedb.org — ou ignore l&apos;entrée.
          </p>
          <ul className="space-y-4">
            {toReview.map((r) => {
              const film = filmsByKey.get(r.key);
              if (!film) return null;
              const other = r.conflictWith ? filmsByLinkKey.get(r.conflictWith) : undefined;
              return (
                <TmdbReviewItem
                  key={r.key}
                  sourceLink={film.uri ? { href: film.uri, label: "Voir sur Letterboxd" } : null}
                  result={r}
                  film={film}
                  conflictLabel={other ? filmLabel(other) : r.conflictWith}
                  disabled={running}
                  onPick={(pick) => resolveFilm(film, pick)}
                  onIgnore={() => setIgnored((s) => new Set(s).add(r.key))}
                />
              );
            })}
          </ul>
        </section>
      )}

      {validated.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-xl font-semibold">Validés à la main ({validated.length})</h2>
          <p className="mb-3 text-sm text-white/60">Un mauvais choix ? Annule-le : l&apos;entrée revient dans la liste à valider.</p>
          <ul className="space-y-2 text-sm">
            {validated.map((v) => (
              <li key={v.film.key} className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
                <span>
                  {filmLabel(v.film)} <span className="text-white/40">→</span>{" "}
                  <span className="text-emerald-300">{v.result.label}</span>
                  {v.result.tmdbType === "tv" && <span className="ml-2 text-xs text-white/50">(série)</span>}
                </span>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => undo(v)}
                  className="shrink-0 rounded-md bg-white/10 px-3 py-1 text-xs hover:bg-white/20 disabled:opacity-40"
                >
                  Annuler
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {[...errors("mal"), ...errors("letterboxd")].length > 0 && !running && (
        <section className="mb-8">
          <h2 className="mb-2 text-xl font-semibold">Erreurs</h2>
          <ul className="space-y-1 text-sm text-red-300">
            {[...errors("mal"), ...errors("letterboxd")].slice(0, 50).map((r) => (
              <li key={r.key}>
                {r.label} — {r.message}
              </li>
            ))}
          </ul>
        </section>
      )}
    </ReseauPage>
  );
}

function Counts({ counts, anime = 0 }: { counts: Partial<Record<ImportItemResult["status"], number>>; anime?: number }) {
  const entries = Object.entries(counts) as [ImportItemResult["status"], number][];
  if (entries.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-3 text-xs">
      {entries.map(([status, n]) => (
        <span key={status} className="rounded-md bg-white/5 px-2 py-1">
          {n} {STATUS_LABELS[status]}
        </span>
      ))}
      {anime > 0 && <span className="rounded-md bg-violet-500/15 px-2 py-1 text-violet-200">dont {anime} rangés dans Animes</span>}
    </p>
  );
}
