import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { addSearchHref } from "@/lib/labels";
import { FocusBanner } from "@/components/FocusBanner";
import { LibraryBrowser } from "@/components/LibraryBrowser";
import { cookies } from "next/headers";
import { getFocusOverview, getLibraryPage } from "@/lib/browse";
import { pageSizeFor, parseViewCookie, VIEW_COOKIE } from "@/lib/browse-shared";
import { hasFilters, parseLibraryQuery, type RawSearchParams } from "@/lib/library-url";
import { getSettings } from "@/lib/settings";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bibliothèque" };

const nf = new Intl.NumberFormat("fr-FR");

export default async function LibraryPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const { id: userId } = await requirePageUser();
  const { env } = getCloudflareContext();
  const { defaultSorts } = await getSettings(env.DB, userId);
  const query = parseLibraryQuery(await searchParams, null, defaultSorts);
  const prefs = parseViewCookie((await cookies()).get(VIEW_COOKIE)?.value);
  // Le bandeau « En ce moment » n'apparaît que sur la vue d'ensemble (page 1, sans filtre).
  const overview = query.page === 1 && !hasFilters(query);
  const [data, focus] = await Promise.all([
    getLibraryPage(env.DB, userId, query, pageSizeFor(prefs)),
    overview ? getFocusOverview(env.DB, userId) : Promise.resolve(null),
  ]);

  const total = Object.values(data.typeCounts).reduce((a, b) => a + b, 0);

  return (
    <main
      className="min-h-screen"
      style={{
        backgroundImage: "radial-gradient(var(--points-1) 1.5px, transparent 1.5px), radial-gradient(var(--points-2) 1.5px, transparent 1.5px)",
        backgroundSize: "34px 34px, 46px 46px",
        backgroundPosition: "0 0, 17px 23px",
      }}
    >
      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="monter mb-6 flex flex-wrap items-center justify-between gap-6">
          <div className="min-w-0">
            <h1 className="videoclub-gresille break-words font-hero text-5xl uppercase leading-none text-[var(--hero-color)] [text-shadow:var(--neon)] sm:text-6xl">
              {/* Sur téléphone, le titre passe à la ligne après « Biblio » plutôt qu'au milieu d'une syllabe. */}
              Biblio
              <wbr />
              thèque
            </h1>
            <p className="mt-2.5 text-white/70">
              {nf.format(total)} œuvre{total > 1 ? "s" : ""} en rayon · films, séries, animés, mangas, jeux et comics
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span
              aria-hidden="true"
              className="videoclub-ouvert hidden rounded-[10px] border-[3px] border-accent-2 px-4 py-2.5 font-display text-lg text-accent-2 [box-shadow:var(--enseigne)] sm:inline-block"
            >
              OUVERT 24/7
            </span>
            <Link href={addSearchHref(query.search, query.type)} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-black hover:opacity-90">
              + Ajouter une œuvre
            </Link>
          </div>
        </div>
        {focus && (
          <div className="mb-8">
            <FocusBanner overview={focus} />
          </div>
        )}
        <LibraryBrowser basePath="/bibliotheque" query={query} data={data} fixedType={false} prefs={prefs} vitrine />
      </div>
    </main>
  );
}
