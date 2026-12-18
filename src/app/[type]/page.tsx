import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MediaCard } from "@/components/MediaCard";
import { FocusBanner } from "@/components/FocusBanner";
import { TopThree } from "@/components/friends/TopThree";
import { getTops } from "@/lib/friends";
import { NewsList } from "@/components/NewsList";
import { TypeSearchBar } from "@/components/TypeSearchBar";
import { SeriesAnimeToggle } from "@/components/SeriesAnimeToggle";
import { ActivityCard } from "@/components/activity/ActivityCard";
import { getFeed, type FeedScope } from "@/lib/activity";
import { getFocusOverview, getTypeOverview } from "@/lib/browse";
import { getSettings } from "@/lib/settings";
import type { LibraryCard } from "@/lib/browse-shared";
import { listNews } from "@/lib/news";
import { addSearchHref, STATUS_ORDER, STATUS_SLUGS, statusLabel, TYPE_LABELS, TYPE_SLUGS, typeFromSlug } from "@/lib/labels";
import { statusesFor, type LibraryStatus } from "@/lib/types";
import { TypeBackdrop, TypeTitle } from "@/components/ambiance/Types";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ type: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const SCOPES: [FeedScope, string, string | null][] = [
  ["all", "Tout", null],
  ["me", "Moi", "moi"],
  ["friends", "Amis", "amis"],
];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const type = typeFromSlug((await params).type);
  return { title: type ? TYPE_LABELS[type] : "Introuvable" };
}

const nf = new Intl.NumberFormat("fr-FR");

function Row({ title, count, cards, href }: { title: string; count: number; cards: LibraryCard[]; href: string }) {
  if (count === 0) return null;
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="type-titre text-xl font-semibold">
          {title} <span className="font-sans text-base font-normal tracking-normal text-white/50">{nf.format(count)}</span>
        </h2>
        <Link href={href} className="text-sm text-white/60 hover:text-white">
          {count > cards.length ? `Tout voir (${nf.format(count)}) →` : "Ouvrir en grille →"}
        </Link>
      </div>
      <ul className="scroll-row -mx-4 -mt-1 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-3">
        {cards.map((card) => (
          <li key={card.entryId} className="w-28 shrink-0 snap-start sm:w-32 lg:w-36">
            <MediaCard card={card} showType={card.type === "anime"} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ordre des rangées : en cours, terminés, favoris, en pause, abandonnés, puis la watchlist. */
/** Jeux : « Joué » après les terminés, « Envies » à côté du backlog (rangées vides masquées pour les autres types). */
const ROWS_BEFORE_FAVORITES: LibraryStatus[] = ["in_progress", "completed", "played"];
const ROWS_AFTER_FAVORITES: LibraryStatus[] = ["on_hold", "dropped", "planned", "wishlist"];

/** Page d'un type : activité récente et une rangée par statut, chacune menant à la grille filtrée. */
export default async function TypePage({ params, searchParams }: Props) {
  const { id: userId } = await requirePageUser();
  const type = typeFromSlug((await params).type);
  if (!type) notFound();
  const scopeParam = (await searchParams).activite;
  const scope: FeedScope = scopeParam === "moi" ? "me" : scopeParam === "amis" ? "friends" : "all";
  const { env } = getCloudflareContext();
  const { timezone, seriesWithAnime } = await getSettings(env.DB, userId);
  // Page Séries avec l'interrupteur « Afficher aussi mes animés » : les animés s'ajoutent partout sur la page.
  const withAnime = type === "tv" && seriesWithAnime;
  const alsoType = withAnime ? "anime" : null;
  const [overview, focus, news, tops] = await Promise.all([
    getTypeOverview(env.DB, userId, type, withAnime),
    getFocusOverview(env.DB, userId, withAnime ? null : type),
    listNews(env.DB, userId, { type, alsoType, unseenOnly: true, limit: 8 }),
    getTops(env.DB, userId, "self"),
  ]);
  const feed = await getFeed(env.DB, userId, { scope, type, alsoType, timeZone: timezone, limit: 12 });
  const top = (tops[type] ?? []).map((t) => t.card);
  const base = `/${TYPE_SLUGS[type]}`;
  const total = Object.values(overview.statusCounts).reduce((a, b) => a + b, 0);
  const listHref = (status: LibraryStatus | null, favorite = false) => {
    const params = new URLSearchParams();
    if (status) params.set("statut", STATUS_SLUGS[status]);
    if (favorite) params.set("favoris", "1");
    const query = params.toString();
    return `${base}/liste${query ? `?${query}` : ""}`;
  };
  const statusRow = (status: LibraryStatus) => (
    <Row
      key={status}
      title={statusLabel(status, type, true)}
      count={overview.statusCounts[status]}
      cards={overview.rows[status]}
      href={listHref(status)}
    />
  );

  // Phrase d'accueil et pastilles : les statuts qui ont des œuvres (en cours d'abord).
  const filled = STATUS_ORDER.filter((st) => statusesFor(type).includes(st) && overview.statusCounts[st] > 0);
  const inProgress = overview.statusCounts.in_progress;
  const line =
    total === 0
      ? null
      : [
          inProgress > 0 ? `${nf.format(inProgress)} ${statusLabel("in_progress", type, inProgress > 1).toLowerCase()}` : null,
          `${nf.format(total)} au total`,
        ]
          .filter(Boolean)
          .join(" · ")
          .concat(".");

  return (
    <TypeBackdrop type={type} className="mx-auto max-w-7xl space-y-10 px-4 py-8">
      <div className="flex flex-wrap items-center gap-8 pt-2">
        <div className="min-w-0 flex-1 basis-[26rem]">
          <TypeTitle type={type} label={TYPE_LABELS[type]} line={line} />
        </div>
        <div className="flex min-w-0 flex-1 basis-[22rem] flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <TypeSearchBar type={type} listPath={listHref(null)} />
            {type === "tv" && <SeriesAnimeToggle initial={seriesWithAnime} />}
          </div>
          {filled.length > 0 && (
            <nav aria-label="Par statut" className="flex flex-wrap gap-2">
              {filled.map((st, i) => (
                <Link
                  key={st}
                  href={listHref(st)}
                  className={`rounded-md px-3.5 py-2 text-sm ${i === 0 ? "bg-accent font-semibold text-black hover:opacity-90" : "border border-dashed border-accent/60 hover:border-solid"}`}
                >
                  {statusLabel(st, type, true)} · {nf.format(overview.statusCounts[st])}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </div>

      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 p-10 text-center text-white/60">
          Pas encore de {TYPE_LABELS[type].toLowerCase()} dans ta bibliothèque.{" "}
          <Link href={addSearchHref(null, type)} className="underline">
            Ajouter une œuvre
          </Link>
        </p>
      ) : (
        <>
          <FocusBanner overview={focus} type={type} types={withAnime ? ["tv", "anime"] : undefined} />

          <TopThree key={top.map((c) => c.entryId).join(",")} type={type} initial={top} />

          {news.length > 0 && (
            <section>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="type-titre text-xl font-semibold">Nouveautés</h2>
                <Link href="/" className="text-sm text-white/60 hover:text-white">
                  Toutes les nouveautés →
                </Link>
              </div>
              <NewsList key={news.map((n) => n.id).join(",")} items={news} showType={false} />
            </section>
          )}

          {(feed.items.length > 0 || scope !== "all") && (
            <section>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="type-titre text-xl font-semibold">Activité récente</h2>
                {(feed.friendCount > 0 || scope !== "all") && (
                  <nav className="flex rounded-lg bg-white/10 p-0.5" aria-label="Activité de qui">
                    {SCOPES.map(([value, label, slug]) => (
                      <Link
                        key={value}
                        href={slug ? `${base}?activite=${slug}` : base}
                        scroll={false}
                        className={`rounded-md px-3 py-1 text-xs ${scope === value ? "bg-white font-semibold text-black" : "text-white/70 hover:text-white"}`}
                      >
                        {label}
                      </Link>
                    ))}
                  </nav>
                )}
              </div>
              {feed.items.length === 0 ? (
                <p className="text-sm text-white/50">{scope === "friends" ? "Rien de récent chez tes amis." : "Rien de récent."}</p>
              ) : (
                <ul className="scroll-row -mx-4 -mt-1 flex gap-3 overflow-x-auto px-4 pt-1 pb-3">
                  {feed.items.map((item) => (
                    <li key={item.id} className="w-72 shrink-0">
                      <ActivityCard item={item} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {ROWS_BEFORE_FAVORITES.map(statusRow)}
          <Row
            title="Favoris ♥"
            count={overview.favoriteCount}
            cards={overview.favorites}
            href={listHref(null, true)}
          />
          {ROWS_AFTER_FAVORITES.map(statusRow)}
        </>
      )}
    </TypeBackdrop>
  );
}
