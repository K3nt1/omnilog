import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommentThread } from "@/components/friends/CommentThread";
import { FriendButton } from "@/components/friends/FriendButton";
import { MediaCard } from "@/components/MediaCard";
import { Pagination } from "@/components/Pagination";
import { RichText } from "@/components/RichText";
import { TYPE_TEXT } from "@/components/calendar/links";
import type { LibraryCard } from "@/lib/browse-shared";
import { friendFocus, friendLibrary, friendReviews, getMember, getPrivacy, getTops, PROFILE_PAGE_SIZE, relationOf, type TopItem } from "@/lib/friends";
import { profileHref, type Privacy } from "@/lib/friends-shared";
import { dateLabel, ficheHref, starsLabel, STATUS_ORDER, STATUS_SLUGS, statusFromSlug, statusLabel, TYPE_LABELS, typeFromSlug, TYPE_SLUGS } from "@/lib/labels";
import { MEDIA_TYPES, statusesFor, type LibraryStatus, type MediaType } from "@/lib/types";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ pseudo: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** Pseudo de l'adresse (encodé ou non selon le chemin pris par la requête). */
const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: decode((await params).pseudo) };
}

/** Statuts qu'un ami montre : bibliothèque (en cours, terminé…), listes (à voir…), envies (jeux). */
function visibleStatuses(privacy: Privacy): LibraryStatus[] {
  return STATUS_ORDER.filter((s) => (s === "planned" ? privacy.lists : s === "wishlist" ? privacy.wishlist : privacy.library));
}

function Poster({ card, rank, className = "w-24 sm:w-28" }: { card: LibraryCard; rank?: number; className?: string }) {
  return (
    <Link href={ficheHref(card.type, card.externalId)} title={card.title} className={`relative block aspect-[2/3] shrink-0 overflow-hidden rounded-lg bg-white/10 ${className}`}>
      {card.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full items-center justify-center p-2 text-center text-xs text-white/60">{card.title}</span>
      )}
      {rank !== undefined && <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 text-xs font-bold">{rank}</span>}
    </Link>
  );
}

function TopsGrid({ tops, title }: { tops: Partial<Record<MediaType, TopItem[]>>; title: string }) {
  const types = MEDIA_TYPES.filter((t) => (tops[t]?.length ?? 0) > 0);
  if (types.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {types.map((t) => (
          <div key={t}>
            <h3 className={`mb-2 text-sm font-semibold ${TYPE_TEXT[t]}`}>{TYPE_LABELS[t]}</h3>
            <ol className="flex gap-3">
              {(tops[t] ?? []).map(({ rank, card }) => (
                <li key={card.entryId} className="w-24 sm:w-28">
                  <Poster card={card} rank={rank} className="w-full" />
                  <p className="mt-1 truncate text-xs" title={card.title}>
                    {card.title}
                  </p>
                  {card.rating !== null && <p className="text-xs text-amber-300">★ {starsLabel(card.rating)}</p>}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Profil d'un membre. Pas ami : son pseudo et son top 1 par type. Ami (ou toi, pour voir ce que tes amis voient) :
 * focus, top 3, bibliothèque, notes et critiques, liens vers son calendrier et son bilan, selon ce qu'il partage.
 */
export default async function ProfilePage({ params, searchParams }: Props) {
  const me = await requirePageUser();
  const username = decode((await params).pseudo);
  const query = await searchParams;
  const { env } = getCloudflareContext();
  const member = await getMember(env.DB, username);
  if (!member) notFound();
  const { relation, since } = await relationOf(env.DB, me.id, member.id);
  const self = relation === "self";
  const friend = relation === "friend" || self;
  const base = profileHref(member.username);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-3xl font-bold">{member.username}</h1>
        <p className="text-sm text-white/50">
          {self
            ? "Ton profil, tel que tes amis le voient."
            : relation === "friend" && since
              ? `Amis depuis ${new Date(since).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })}`
              : "Membre d'Omnilog"}
        </p>
      </div>
      <FriendButton username={member.username} relation={relation} />
    </div>
  );

  if (!friend) {
    const tops = await getTops(env.DB, member.id, "other", false);
    return (
      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
        {header}
        <TopsGrid tops={tops} title="Son top 1" />
        <p className="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-white/60">
          {relation === "received"
            ? `${member.username} veut être ton ami : accepte pour voir sa bibliothèque, ses notes et son activité.`
            : relation === "sent"
              ? `Ta demande est envoyée : quand ${member.username} l'aura acceptée, tu verras sa bibliothèque, ses notes et son activité.`
              : `Deviens ami avec ${member.username} pour voir sa bibliothèque, ses notes et son activité.`}
        </p>
      </main>
    );
  }

  const privacy = await getPrivacy(env.DB, member.id);
  const tab = first(query.onglet) === "critiques" && (privacy.ratings || privacy.reviews) ? "critiques" : "bibliotheque";
  const page = Math.max(1, Math.min(1000, Number.parseInt(first(query.page) ?? "1", 10) || 1));
  const statuses = visibleStatuses(privacy);

  const [tops, focus] = await Promise.all([
    getTops(env.DB, member.id, "friend", privacy.ratings),
    privacy.focus ? friendFocus(env.DB, member.id, privacy.ratings) : Promise.resolve([]),
  ]);

  const tabLink = (active: boolean) => `rounded-md px-3 py-1 text-sm ${active ? "bg-white font-semibold text-black" : "text-white/70 hover:text-white"}`;
  const chip = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${active ? "border-white bg-white text-black" : "border-white/15 text-white/75 hover:border-white/40"}`;
  const href = (change: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const keep = { onglet: tab === "critiques" ? "critiques" : null, oeuvre: tab === "critiques" ? (first(query.oeuvre) ?? null) : null };
    for (const [k, v] of Object.entries({ ...keep, ...change })) if (v) p.set(k, v);
    const s = p.toString();
    return `${base}${s ? `?${s}` : ""}`;
  };

  let body: React.ReactNode;
  if (tab === "critiques") {
    // ?oeuvre=12 : seulement ses critiques de cette œuvre (lien « Voir ses N critiques » d'une fiche).
    const work = Number.parseInt(first(query.oeuvre) ?? "", 10);
    const entryId = Number.isInteger(work) && work > 0 ? work : null;
    const { items, more } = await friendReviews(env.DB, member.id, { ratings: privacy.ratings, reviews: privacy.reviews, page, entryId });
    body = (
      <>
        {entryId && (
          <p className="text-sm text-white/60">
            {items[0] ? <>Sur « {items[0].card.title} » · </> : null}
            <Link href={`${base}?onglet=critiques`} className="text-sky-300 hover:underline">
              Toutes ses critiques
            </Link>
          </p>
        )}
        {items.length === 0 ? (
          <p className="text-sm text-white/60">Pas encore de note ni de critique.</p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.id} className="flex gap-3 rounded-lg bg-white/5 p-3 ring-1 ring-white/10">
                <Poster card={item.card} className="w-14" />
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  <p>
                    <Link href={ficheHref(item.card.type, item.card.externalId)} className="font-medium hover:underline">
                      {item.card.title}
                    </Link>
                    {item.kind === "season" && item.season !== null && <span className="text-white/60"> · Saison {item.season}</span>}
                  </p>
                  <p className="text-xs text-white/50">
                    {item.rating !== null && <span className="mr-2 text-amber-300">★ {starsLabel(item.rating)}</span>}
                    {item.loggedAt ? dateLabel(item.loggedAt) : "Sans date"}
                  </p>
                  {item.review && <RichText text={item.review} className="whitespace-pre-line text-white/80" />}
                  {item.review && <CommentThread target={item.id} count={item.comments} />}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between text-sm">
          {page > 1 ? (
            <Link href={href({ page: page > 2 ? String(page - 1) : null })} className="text-sky-300 hover:underline">
              ← Plus récentes
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link href={href({ page: String(page + 1) })} className="text-sky-300 hover:underline">
              Plus anciennes →
            </Link>
          )}
        </div>
      </>
    );
  } else if (statuses.length === 0) {
    body = <p className="text-sm text-white/60">{member.username} ne partage pas sa bibliothèque.</p>;
  } else {
    const typeParam = typeFromSlug(first(query.type));
    const statusParam = statusFromSlug(first(query.statut));
    const chosen = statusParam && statuses.includes(statusParam) ? [statusParam] : statuses;
    let type: MediaType = typeParam ?? "movie";
    let library = await friendLibrary(env.DB, member.id, { type, statuses: chosen, page, showRatings: privacy.ratings });
    // Sans type choisi : le premier type où il y a quelque chose.
    if (!typeParam && library.total === 0) {
      const firstType = MEDIA_TYPES.find((t) => (library.counts[t] ?? 0) > 0);
      if (firstType) {
        type = firstType;
        library = await friendLibrary(env.DB, member.id, { type, statuses: chosen, page, showRatings: privacy.ratings });
      }
    }
    const typeStatuses = statuses.filter((s) => statusesFor(type).includes(s));
    const pageCount = Math.ceil(library.total / PROFILE_PAGE_SIZE);
    const statusSlug = chosen.length === 1 ? STATUS_SLUGS[chosen[0]] : null;
    body = (
      <>
        <div className="flex flex-wrap gap-2">
          {MEDIA_TYPES.map((t) => (
            <Link key={t} href={href({ type: TYPE_SLUGS[t], statut: statusSlug })} scroll={false} className={chip(t === type)}>
              {TYPE_LABELS[t]} <span className="opacity-60">{library.counts[t] ?? 0}</span>
            </Link>
          ))}
        </div>
        {typeStatuses.length > 1 && (
          <div className="flex flex-wrap gap-2">
            <Link href={href({ type: TYPE_SLUGS[type] })} scroll={false} className={chip(chosen.length !== 1)}>
              Tout
            </Link>
            {typeStatuses.map((s) => (
              <Link key={s} href={href({ type: TYPE_SLUGS[type], statut: STATUS_SLUGS[s] })} scroll={false} className={chip(chosen.length === 1 && chosen[0] === s)}>
                {statusLabel(s, type, true)}
              </Link>
            ))}
          </div>
        )}
        {library.cards.length === 0 ? (
          <p className="text-sm text-white/60">Rien ici.</p>
        ) : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {library.cards.map((card) => (
              <MediaCard key={card.entryId} card={card} actions={false} compact />
            ))}
          </div>
        )}
        <Pagination page={page} pageCount={pageCount} hrefFor={(p) => href({ type: TYPE_SLUGS[type], statut: statusSlug, page: p > 1 ? String(p) : null })} />
      </>
    );
  }

  const de = `?de=${encodeURIComponent(member.username)}`;
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      {header}

      {(privacy.calendar || privacy.bilan) && (
        <nav className="flex flex-wrap gap-2">
          {privacy.calendar && (
            <Link href={self ? "/calendrier" : `/calendrier${de}`} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
              📅 {self ? "Mon calendrier" : "Son calendrier"}
            </Link>
          )}
          {privacy.bilan && (
            <Link href={self ? "/bilan" : `/bilan${de}`} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
              🎁 {self ? "Mon bilan" : "Son bilan"}
            </Link>
          )}
        </nav>
      )}

      {focus.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">🎯 En ce moment</h2>
          <ul className="flex gap-3 overflow-x-auto pb-1">
            {focus.map((card) => (
              <li key={card.entryId} className="w-24 shrink-0 sm:w-28">
                <Poster card={card} className="w-full" />
                <p className={`mt-1 text-[11px] ${TYPE_TEXT[card.type]}`}>{TYPE_LABELS[card.type]}</p>
                <p className="truncate text-xs" title={card.title}>
                  {card.title}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <TopsGrid tops={tops} title="Top 3" />

      <section className="space-y-4">
        <div className="flex rounded-lg bg-white/10 p-0.5 sm:w-fit">
          <Link href={base} className={tabLink(tab === "bibliotheque")}>
            Bibliothèque
          </Link>
          {(privacy.ratings || privacy.reviews) && (
            <Link href={`${base}?onglet=critiques`} className={tabLink(tab === "critiques")}>
              {privacy.ratings && privacy.reviews ? "Notes et critiques" : privacy.ratings ? "Notes" : "Critiques"}
            </Link>
          )}
        </div>
        {body}
      </section>
    </main>
  );
}
