"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ficheHref, plannedLabel, statusLabel, TYPE_LABELS } from "@/lib/labels";
import {
  MEDIA_TYPES,
  type LibraryStatus,
  type MediaType,
  type SearchResponse,
  type SearchResult,
} from "@/lib/types";

type AddState = "adding" | "error";

const CACHE_KEY = "omnilog:recherche";

/** Derniers résultats gardés dans l'onglet : au retour sur la page, ils réapparaissent sans nouvelle recherche. */
function readCache(key: string): SearchResponse | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "null") as { key: string; data: SearchResponse } | null;
    return cached?.key === key ? cached.data : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, data: SearchResponse) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ key, data }));
  } catch {
    // Stockage indisponible (navigation privée…) : la recherche sera simplement relancée.
  }
}

function searchUrl(q: string, types: string, genre: string | null): string {
  // Sans texte, on garde quand même les types cochés s'ils ne le sont pas tous (venue d'une page de type).
  if (!q) return types && types.split(",").length < MEDIA_TYPES.length ? `/recherche?${new URLSearchParams({ types })}` : "/recherche";
  const params = new URLSearchParams({ q, types });
  if (genre) params.set("genre", genre);
  return `/recherche?${params}`;
}

/** Formulaire d'ajout à la main, prérempli avec la recherche (et le type s'il n'y en a qu'un de coché). */
function manualHref(title: string, types: Set<MediaType>): string {
  const params = new URLSearchParams({ titre: title.slice(0, 200) });
  if (types.size === 1) params.set("type", [...types][0]);
  return `/ajouter?${params}`;
}

function parseTypes(value: string | null): Set<MediaType> {
  const types = (value ?? "").split(",").filter((t): t is MediaType => (MEDIA_TYPES as readonly string[]).includes(t));
  return new Set(types.length > 0 ? types : MEDIA_TYPES);
}

export default function Page() {
  // useSearchParams demande une frontière Suspense (la page est rendue côté navigateur).
  return (
    <Suspense fallback={null}>
      <SearchPage />
    </Suspense>
  );
}

function SearchPage() {
  // La recherche vit dans l'adresse (?q=…&types=…) : le bouton retour la retrouve.
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [types, setTypes] = useState<Set<MediaType>>(() => parseTypes(params.get("types")));
  const initialKey = `${(params.get("q") ?? "").trim()}|${[...parseTypes(params.get("types"))].join(",")}`;
  const [data, setData] = useState<SearchResponse | null>(() => (typeof window === "undefined" ? null : readCache(initialKey)));
  const restoredKey = useRef(data ? initialKey : null);
  // Filtre par genre, appliqué sur les résultats déjà reçus (aucune nouvelle recherche).
  const [genre, setGenre] = useState<string | null>(params.get("genre"));
  const genreRef = useRef(genre);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addStates, setAddStates] = useState<Record<string, AddState>>({});

  const trimmed = query.trim();
  const typesParam = [...types].join(",");
  const active = trimmed.length >= 2;

  // Recherche automatique 400 ms après la dernière frappe.
  useEffect(() => {
    const key = `${trimmed}|${typesParam}`;
    const url = searchUrl(trimmed, typesParam, genreRef.current);
    if (trimmed.length < 2) {
      window.history.replaceState(null, "", url);
      return;
    }
    // Résultats restaurés au retour sur la page : affichés tout de suite, puis rafraîchis en silence
    // (une œuvre a pu être ajoutée depuis sa fiche entre-temps).
    const restored = restoredKey.current === key;
    restoredKey.current = null;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      window.history.replaceState(null, "", url);
      if (!restored) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ q: trimmed, types: typesParam });
        const res = await fetch(`/api/search?${params}`, { signal: controller.signal });
        const json = (await res.json()) as SearchResponse & { error?: string };
        if (!res.ok) throw new Error(json.error ?? "Recherche impossible.");
        setData(json);
        writeCache(key, json);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Recherche impossible.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, restored ? 0 : 400);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [trimmed, typesParam]);

  // Genres présents dans les résultats, avec leur nombre.
  const genreOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data?.results ?? []) for (const g of r.genres ?? []) counts.set(g, (counts.get(g) ?? 0) + 1);
    return [...counts].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  }, [data]);

  function chooseGenre(value: string | null) {
    setGenre(value);
    genreRef.current = value;
    window.history.replaceState(null, "", searchUrl(trimmed, typesParam, value));
  }

  const grouped = useMemo(() => {
    const groups = new Map<MediaType, SearchResult[]>();
    for (const result of data?.results ?? []) {
      if (genre && !(result.genres ?? []).includes(genre)) continue;
      const group = result.asSeries ? "tv" : result.type;
      groups.set(group, [...(groups.get(group) ?? []), result]);
    }
    return MEDIA_TYPES.filter((t) => groups.has(t)).map((t) => [t, groups.get(t)!] as const);
  }, [data, genre]);

  function toggleType(type: MediaType) {
    setTypes((current) => {
      const next = new Set(current);
      if (next.has(type) && next.size > 1) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  async function add(result: SearchResult, wanted: LibraryStatus = "planned") {
    setAddStates((s) => ({ ...s, [result.key]: "adding" }));
    try {
      const res = await fetch("/api/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Une série / un film TMDB qui est un anime part dans Animes (correspondance MAL ↔ TMDB).
        body: JSON.stringify({ type: result.type, externalId: result.externalId, status: wanted, routeAnime: true }),
      });
      const json = (await res.json()) as { status?: LibraryStatus; error?: string; routedTo?: { type: "anime"; externalId: string } | null };
      if (!res.ok || !json.status) throw new Error(json.error ?? "Ajout impossible.");
      const status = json.status;
      const routed = json.routedTo ?? null;
      setData((current) =>
        current && {
          ...current,
          results: current.results.map((r) => (r.key === result.key ? { ...r, libraryStatus: status, routedAnime: routed !== null } : r)),
        },
      );
      setAddStates((s) => {
        const next = { ...s };
        delete next[result.key];
        return next;
      });
    } catch {
      setAddStates((s) => ({ ...s, [result.key]: "error" }));
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-3xl font-bold">Rechercher</h1>

      <input
        type="search"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Un film, une série, un anime, un manga, un jeu…"
        className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-lg outline-none focus:border-white/40"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        {MEDIA_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => toggleType(type)}
            aria-pressed={types.has(type)}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              types.has(type) ? "border-white bg-white text-black" : "border-white/20 text-white/60 hover:text-white"
            }`}
          >
            {TYPE_LABELS[type]}
          </button>
        ))}
        {active && (genreOptions.length > 0 || genre) && (
          <select
            value={genre ?? ""}
            onChange={(e) => chooseGenre(e.target.value || null)}
            aria-label="Filtrer par genre"
            className="rounded-full border border-white/20 bg-neutral-950 px-3 py-1 text-sm text-white/80 outline-none focus:border-white/50"
          >
            <option value="">Tous les genres</option>
            {genre && !genreOptions.some(([g]) => g === genre) && <option value={genre}>{genre}</option>}
            {genreOptions.map(([g, n]) => (
              <option key={g} value={g}>
                {g} ({n})
              </option>
            ))}
          </select>
        )}
      </div>

      {active && loading && <p className="mt-6 text-white/60">Recherche…</p>}
      {active && error && <p className="mt-6 text-red-400">{error}</p>}
      {active && data && data.errors.length > 0 && (
        <p className="mt-6 rounded-lg bg-amber-500/10 px-4 py-2 text-sm text-amber-300">
          Résultats partiels : {data.errors.map((e) => e.message).join(" · ")}
        </p>
      )}
      {active && data && !loading && data.results.length > 0 && grouped.length === 0 && genre && (
        <p className="mt-6 text-white/60">
          Aucun résultat dans le genre « {genre} ».{" "}
          <button type="button" onClick={() => chooseGenre(null)} className="underline">
            Voir tous les genres
          </button>
        </p>
      )}
      {active && data && !loading && data.results.length === 0 && (
        <p className="mt-6 text-white/60">
          Aucun résultat.{trimmed.length < 3 && " Les animes et mangas demandent au moins 3 caractères."}
        </p>
      )}
      {active && data && !loading && (
        <p className="mt-6 text-sm text-white/60">
          Introuvable ?{" "}
          <Link href={manualHref(trimmed, types)} className="text-sky-300 hover:underline">
            Ajouter « {trimmed} » à la main
          </Link>
          {types.has("game") && " · ou colle le lien Backloggd / IGDB du jeu dans la recherche"}
        </p>
      )}

      {active && grouped.map(([type, results]) => (
        <section key={type} id={`groupe-${type}`} className="mt-10 scroll-mt-20">
          <h2 className="mb-4 flex flex-wrap items-baseline gap-x-3 text-xl font-semibold">
            {TYPE_LABELS[type]}
            {/* Séries et Animes cochés : les animes ont leur groupe, on le signale en haut des séries. */}
            {type === "tv" && grouped.some(([t]) => t === "anime") && (
              <a href="#groupe-anime" className="text-sm font-normal text-sky-300 hover:underline">
                Aussi dans Animes ↓
              </a>
            )}
          </h2>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {results.map((r) => (
              <li key={r.key} className="flex flex-col">
                <Link href={ficheHref(r.type, r.externalId)} className="relative block aspect-[2/3] overflow-hidden rounded-lg bg-white/5 ring-1 ring-white/10 transition hover:ring-white/40">
                  {r.asSeries && <span className="absolute left-1.5 top-1.5 rounded bg-violet-600/90 px-1.5 py-0.5 text-[11px] font-medium">Animé</span>}
                  {r.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center p-2 text-center text-xs text-white/40">
                      Pas d&apos;affiche
                    </div>
                  )}
                </Link>
                <Link href={ficheHref(r.type, r.externalId)} className="mt-2 line-clamp-2 text-sm font-medium hover:underline" title={r.title}>
                  {r.title}
                </Link>
                <p className="line-clamp-1 text-xs text-white/50">
                  {[r.year, r.originalTitle].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-2">
                  {r.libraryStatus ? (
                    <span className="inline-block rounded-md bg-emerald-500/15 px-2 py-1 text-xs text-emerald-300">
                      ✓ {r.asSeries || r.routedAnime ? "Dans tes Animés" : statusLabel(r.libraryStatus, r.type)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => add(r)}
                      disabled={addStates[r.key] === "adding"}
                      className="w-full rounded-md bg-white/10 px-2 py-1 text-xs hover:bg-white/20 disabled:opacity-50"
                    >
                      {addStates[r.key] === "adding"
                        ? "Ajout…"
                        : addStates[r.key] === "error"
                          ? "Échec, réessayer"
                          : `+ ${plannedLabel(r.type)}`}
                    </button>
                  )}
                  {/* Jeu : « Envies » pour un jeu que tu n'as pas encore. */}
                  {!r.libraryStatus && r.type === "game" && addStates[r.key] !== "adding" && (
                    <button type="button" onClick={() => add(r, "wishlist")} className="mt-1 w-full rounded-md px-2 py-0.5 text-xs text-white/60 hover:bg-white/10 hover:text-white">
                      + Envies
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <footer className="mt-16 border-t border-white/10 pt-4 text-xs text-white/40">
        Données : TMDB (films, séries), IGDB (jeux), MyAnimeList (animes, mangas). Ce produit utilise l&apos;API
        TMDB mais n&apos;est ni approuvé ni certifié par TMDB.
      </footer>
    </main>
  );
}