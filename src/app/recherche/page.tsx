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
  // Statuts après un ajout (résultats, collections, mot-clé) : la carte se met à jour sans relancer la recherche.
  const [overrides, setOverrides] = useState<Record<string, { status: LibraryStatus; routed: boolean }>>({});
  // « Voir plus » : dernière page chargée et « il en reste », par groupe.
  const [pages, setPages] = useState<Partial<Record<MediaType, { page: number; more: boolean; loading: boolean }>>>({});
  // Collection dépliée (« Collection Pokémon ») et recherche par mot-clé, à la demande.
  const [collection, setCollection] = useState<
    { id: number; name: string; results: SearchResult[] | null; error: string | null; adding: boolean } | null
  >(null);
  const [keyword, setKeyword] = useState<{ keyword: string | null; results: SearchResult[] | null; error: string | null } | null>(null);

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
        setPages({});
        setCollection(null);
        setKeyword(null);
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

  /** « Voir plus » d'un groupe : sa page suivante, ajoutée à la suite. Séries sans Animes cochés : animes compris. */
  async function loadMore(group: MediaType) {
    const next = (pages[group]?.page ?? 1) + 1;
    setPages((p) => ({ ...p, [group]: { page: next - 1, more: true, loading: true } }));
    try {
      const params = new URLSearchParams({ q: trimmed, types: group, page: String(next) });
      // Animes cochés aussi : ils ont leur propre « Voir plus », pas de doublon dans les séries.
      if (group === "tv" && types.has("anime")) params.set("sansAnimes", "1");
      const res = await fetch(`/api/search?${params}`);
      const json = (await res.json()) as SearchResponse & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Recherche impossible.");
      const more = Boolean(json.more?.[group] || (group === "tv" && json.more?.anime));
      setData((current) => {
        if (!current) return current;
        const known = new Set(current.results.map((r) => r.key));
        const updated = { ...current, results: [...current.results, ...json.results.filter((r) => !known.has(r.key))] };
        writeCache(`${trimmed}|${typesParam}`, updated);
        return updated;
      });
      setPages((p) => ({ ...p, [group]: { page: next, more, loading: false } }));
    } catch {
      setPages((p) => ({ ...p, [group]: { page: next - 1, more: true, loading: false } }));
    }
  }

  const hasMore = (group: MediaType) => {
    const state = pages[group];
    if (state) return state.more;
    return Boolean(data?.more?.[group] || (group === "tv" && !types.has("anime") && data?.more?.anime));
  };

  async function openCollection(id: number, name: string) {
    if (collection?.id === id) return setCollection(null);
    setCollection({ id, name, results: null, error: null, adding: false });
    try {
      const res = await fetch(`/api/search/collection/${id}`);
      const json = (await res.json()) as { name?: string; results?: SearchResult[]; error?: string };
      if (!res.ok || !json.results) throw new Error(json.error ?? "Collection indisponible.");
      setCollection({ id, name: json.name ?? name, results: json.results, error: null, adding: false });
    } catch (e) {
      setCollection({ id, name, results: null, error: e instanceof Error ? e.message : "Collection indisponible.", adding: false });
    }
  }

  /** « Tout ajouter » : les films de la collection que tu n'as pas encore, en « à voir ». */
  async function addCollection() {
    if (!collection?.results) return;
    setCollection({ ...collection, adding: true, error: null });
    try {
      const res = await fetch(`/api/search/collection/${collection.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "planned" }),
      });
      const json = (await res.json()) as { results?: SearchResult[]; error?: string };
      if (!res.ok || !json.results) throw new Error(json.error ?? "Ajout impossible.");
      setOverrides((o) => ({
        ...o,
        ...Object.fromEntries(json.results!.filter((r) => r.libraryStatus).map((r) => [r.key, { status: r.libraryStatus!, routed: false }])),
      }));
      setCollection({ ...collection, results: json.results, adding: false });
    } catch (e) {
      setCollection({ ...collection, adding: false, error: e instanceof Error ? e.message : "Ajout impossible." });
    }
  }

  async function loadKeyword() {
    setKeyword({ keyword: null, results: null, error: null });
    try {
      const params = new URLSearchParams({ q: trimmed, types: [...types].filter((t) => t === "movie" || t === "tv").join(",") });
      const res = await fetch(`/api/search/mot-cle?${params}`);
      const json = (await res.json()) as { keyword?: string | null; results?: SearchResult[]; error?: string };
      if (!res.ok || !json.results) throw new Error(json.error ?? "Recherche par mot-clé indisponible.");
      const shown = new Set((data?.results ?? []).map((r) => r.key));
      setKeyword({ keyword: json.keyword ?? null, results: json.results.filter((r) => !shown.has(r.key)), error: null });
    } catch (e) {
      setKeyword({ keyword: null, results: null, error: e instanceof Error ? e.message : "Recherche par mot-clé indisponible." });
    }
  }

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
      setOverrides((o) => ({ ...o, [result.key]: { status, routed: Boolean(json.routedTo) } }));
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
      {active && data?.suggestion && !loading && (
        <p className="mt-6 text-white/80">
          Tu voulais dire{" "}
          <button type="button" onClick={() => setQuery(data.suggestion!)} className="font-semibold text-sky-300 underline-offset-2 hover:underline">
            {data.suggestion}
          </button>{" "}
          ?
        </p>
      )}
      {active && !loading && (data?.collections?.length ?? 0) > 0 && types.has("movie") && (
        <section className="mt-8" aria-label="Collections de films">
          <div className="flex flex-wrap gap-2">
            {data!.collections!.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => openCollection(c.id, c.name)}
                aria-expanded={collection?.id === c.id}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm ${collection?.id === c.id ? "border-white bg-white/10" : "border-white/20 hover:border-white/50"}`}
              >
                {c.posterUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.posterUrl} alt="" className="h-9 w-6 rounded object-cover" />
                )}
                📚 {c.name}
              </button>
            ))}
          </div>
          {collection && (
            <div className="mt-4 rounded-xl border border-white/10 p-4">
              {!collection.results && !collection.error && <p className="text-sm text-white/60">Chargement de la collection…</p>}
              {collection.error && <p className="text-sm text-red-400">{collection.error}</p>}
              {collection.results && (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">
                      {collection.name} <span className="text-sm font-normal text-white/50">{collection.results.length} films</span>
                    </h2>
                    {(() => {
                      const missing = collection.results.filter((r) => !(overrides[r.key]?.status ?? r.libraryStatus)).length;
                      return missing > 0 ? (
                        <button
                          type="button"
                          onClick={addCollection}
                          disabled={collection.adding}
                          className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-black hover:bg-white/90 disabled:opacity-50"
                        >
                          {collection.adding ? "Ajout…" : `+ Tout ajouter à voir (${missing})`}
                        </button>
                      ) : (
                        <span className="text-sm text-emerald-300">✓ Toute la collection est dans ta bibliothèque</span>
                      );
                    })()}
                  </div>
                  <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {collection.results.map((r) => (
                      <ResultCard key={r.key} r={r} state={addStates[r.key]} override={overrides[r.key]} onAdd={add} />
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      )}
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
              <ResultCard key={r.key} r={r} state={addStates[r.key]} override={overrides[r.key]} onAdd={add} />
            ))}
          </ul>
          {hasMore(type) && !genre && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => loadMore(type)}
                disabled={pages[type]?.loading}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm hover:border-white/50 disabled:opacity-50"
              >
                {pages[type]?.loading ? "Chargement…" : "Voir plus"}
              </button>
            </div>
          )}
        </section>
      ))}

      {active && data && !loading && (types.has("movie") || types.has("tv")) && (
        <section className="mt-10">
          {!keyword ? (
            <button type="button" onClick={loadKeyword} className="text-sm text-sky-300 hover:underline">
              Autres œuvres avec le mot-clé « {trimmed} » →
            </button>
          ) : keyword.error ? (
            <p className="text-sm text-red-400">{keyword.error}</p>
          ) : !keyword.results ? (
            <p className="text-sm text-white/60">Recherche par mot-clé…</p>
          ) : keyword.results.length === 0 ? (
            <p className="text-sm text-white/60">{keyword.keyword ? `Rien de plus avec le mot-clé « ${keyword.keyword} ».` : `Aucun mot-clé « ${trimmed} ».`}</p>
          ) : (
            <>
              <h2 className="mb-4 text-xl font-semibold">Avec le mot-clé « {keyword.keyword} »</h2>
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {keyword.results.map((r) => (
                  <ResultCard key={r.key} r={r} state={addStates[r.key]} override={overrides[r.key]} onAdd={add} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <footer className="mt-16 border-t border-white/10 pt-4 text-xs text-white/40">
        Données : TMDB (films, séries), IGDB (jeux), MyAnimeList (animes, mangas). Ce produit utilise l&apos;API
        TMDB mais n&apos;est ni approuvé ni certifié par TMDB.
      </footer>
    </main>
  );
}

/** Une œuvre trouvée : affiche, titre, et bouton d'ajout (ou son statut dans ta bibliothèque). */
function ResultCard({
  r,
  state,
  override,
  onAdd,
}: {
  r: SearchResult;
  state: AddState | undefined;
  override: { status: LibraryStatus; routed: boolean } | undefined;
  onAdd: (r: SearchResult, wanted?: LibraryStatus) => void;
}) {
  const status = override?.status ?? r.libraryStatus;
  const routed = override?.routed ?? r.routedAnime === true;
  return (
    <li className="flex flex-col">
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
        {status ? (
          <span className="inline-block rounded-md bg-emerald-500/15 px-2 py-1 text-xs text-emerald-300">
            ✓ {r.asSeries || routed ? "Dans tes Animés" : statusLabel(status, r.type)}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onAdd(r)}
            disabled={state === "adding"}
            className="w-full rounded-md bg-white/10 px-2 py-1 text-xs hover:bg-white/20 disabled:opacity-50"
          >
            {state === "adding"
              ? "Ajout…"
              : state === "error"
                ? "Échec, réessayer"
                : `+ ${plannedLabel(r.type)}`}
          </button>
        )}
        {/* Jeu : « Envies » pour un jeu que tu n'as pas encore. */}
        {!status && r.type === "game" && state !== "adding" && (
          <button type="button" onClick={() => onAdd(r, "wishlist")} className="mt-1 w-full rounded-md px-2 py-0.5 text-xs text-white/60 hover:bg-white/10 hover:text-white">
            + Envies
          </button>
        )}
      </div>
    </li>
  );
}
