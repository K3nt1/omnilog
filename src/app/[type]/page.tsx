import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MediaCard } from "@/components/MediaCard";
import { FocusBanner } from "@/components/FocusBanner";
import { TopThree } from "@/components/friends/TopThree";
import { getTops } from "@/lib/friends";
import { NewsList } from "@/components/NewsList";
import { ActivityCard } from "@/components/activity/ActivityCard";
import { getFeed, type FeedScope } from "@/lib/activity";
import { getFocusOverview, getTypeOverview } from "@/lib/browse";
import { getSettings } from "@/lib/settings";
import type { LibraryCard } from "@/lib/browse-shared";
import { listNews } from "@/lib/news";
import {
  STATUS_SLUGS,
  statusLabel,
  TYPE_LABELS,
  TYPE_SLUGS,
  typeFromSlug,
} from "@/lib/labels";
import type { LibraryStatus } from "@/lib/types";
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
        <h2 className="text-xl font-semibold">
          {title} <span className="text-base font-normal text-white/50">{nf.format(count)}</span>
        </h2>
        <Link href={href} className="text-sm text-white/60 hover:text-white">
          {count > cards.length ? `Tout voir (${nf.format(count)}) →` : "Ouvrir en grille →"}
        </Link>
      </div>
      <ul className="scroll-row -mx-4 -mt-1 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-3">
        {cards.map((card) => (
          <li key={card.entryId} className="w-28 shrink-0 snap-start sm:w-32 lg:w-36">
            <MediaCard card={card} />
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
  const { timezone } = await getSettings(env.DB, userId);
  const [overview, focus, news, tops] = await Promise.all([
    getTypeOverview(env.DB, userId, type),
    getFocusOverview(env.DB, userId, type),
    listNews(env.DB, userId, { type, unseenOnly: true, limit: 8 }),
    getTops(env.DB, userId, "self"),
  ]);
  const feed = await getFeed(env.DB, userId, { scope, type, timeZone: timezone, limit: 12 });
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

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">
          {TYPE_LABELS[type]} <span className="text-xl font-normal text-white/50">{nf.format(total)}</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <form action={`${base}/liste`} className="flex">
            <input
              type="search"
              name="q"
              placeholder={`Chercher dans mes ${TYPE_LABELS[type].toLowerCase()}…`}
              aria-label={`Chercher dans mes ${TYPE_LABELS[type].toLowerCase()}`}
              className="w-56 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-white/40"
            />
          </form>
          <Link href={listHref(null)} className="rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
            Toute la liste
          </Link>
          <Link href="/recherche" className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-white/90">
            + Ajouter
          </Link>
        </div>
      </div>

      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 p-10 text-center text-white/60">
          Pas encore de {TYPE_LABELS[type].toLowerCase()} dans ta bibliothèque.{" "}
          <Link href="/recherche" className="underline">
            Ajouter une œuvre
          </Link>
        </p>
      ) : (
        <>
          <FocusBanner overview={focus} type={type} />

          <TopThree key={top.map((c) => c.entryId).join(",")} type={type} initial={top} />

          {news.length > 0 && (
            <section>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold">Nouveautés</h2>
                <Link href="/aujourdhui" className="text-sm text-white/60 hover:text-white">
                  Toutes les nouveautés →
                </Link>
              </div>
              <NewsList key={news.map((n) => n.id).join(",")} items={news} showType={false} />
            </section>
          )}

          {(feed.items.length > 0 || scope !== "all") && (
            <section>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold">Activité récente</h2>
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
    </main>
  );
}
