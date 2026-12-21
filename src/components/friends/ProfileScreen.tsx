import { getCloudflareContext } from "@opennextjs/cloudflare";
import { SpoilerGate } from "@/components/rich/SpoilerGate";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Avatar, ChaleurPage, Label, Panel, warmChip } from "@/components/ambiance/Chaleur";
import { ProfileTabs } from "@/components/friends/ProfileTabs";
import { feedbackBadges } from "@/lib/feedback";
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


type Props = { pseudo: string; searchParams: Record<string, string | string[] | undefined> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** Pseudo de l'adresse (encodé ou non selon le chemin pris par la requête). */
const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};


/** Statuts qu'un ami montre : bibliothèque (en cours, terminé…), listes (à voir…), envies (jeux). */
function visibleStatuses(privacy: Privacy): LibraryStatus[] {
  return STATUS_ORDER.filter((s) => (s === "planned" ? privacy.lists : s === "wishlist" ? privacy.wishlist : privacy.library));
}

function Poster({ card, rank, className = "w-24 sm:w-28" }: { card: LibraryCard; rank?: number; className?: string }) {
  return (
    <Link
      href={ficheHref(card.type, card.externalId)}
      title={card.title}
      className={`relative block aspect-[2/3] shrink-0 overflow-hidden bg-white/10 ${className}`}
    >
      {card.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full items-center justify-center p-2 text-center text-xs text-white/60">{card.title}</span>
      )}
      {rank !== undefined && <span className="absolute left-1 top-1 rounded-full bg-accent px-1.5 text-xs font-black text-[#fff]">{rank}</span>}
    </Link>
  );
}

const ROTS = ["-2deg", "1.5deg", "-1deg"];

/** Un polaroïd : l'affiche dans un cadre blanc, le titre écrit à la main. */
function Polaroid({
  card,
  index,
  children,
  size = "w-[6.5rem] shrink-0 sm:w-28",
}: {
  card: LibraryCard;
  index: number;
  children?: React.ReactNode;
  /** Largeur : fixe (rangée qui défile), ou celle de sa colonne de grille. */
  size?: string;
}) {
  return (
    <li
      className={`polaroid ${size} bg-neutral-900 p-2 pb-2.5 shadow-[0_6px_16px_rgb(0_0_0/0.14)]`}
      style={{ "--tilt": ROTS[index % 3] } as React.CSSProperties}
    >
      <Poster card={card} className="w-full" />
      <p className="mt-1.5 truncate font-hand text-[19px] leading-none" title={card.title}>
        {card.title}
      </p>
      {children}
    </li>
  );
}

function TopsGrid({ tops, title }: { tops: Partial<Record<MediaType, TopItem[]>>; title: string }) {
  const types = MEDIA_TYPES.filter((t) => (tops[t]?.length ?? 0) > 0);
  if (types.length === 0) return null;
  return (
    <Panel>
      <Label>{title}</Label>
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        {types.map((t) => (
          <div key={t} className="w-full min-w-0 sm:w-auto">
            <h3 className={`mb-3 text-sm font-extrabold ${TYPE_TEXT[t]}`}>{TYPE_LABELS[t]}</h3>
            {/* Téléphone : trois colonnes à la largeur du cadre (trois polaroïds de taille fixe débordaient). */}
            <ol className="grid grid-cols-3 gap-2.5 sm:flex sm:gap-3.5">
              {(tops[t] ?? []).map(({ rank, card }, i) => (
                <Polaroid key={card.entryId} card={card} index={i} size="min-w-0 sm:w-28 sm:shrink-0">
                  <p className="mt-0.5 text-[11px] text-white/60">
                    n° {rank}
                    {card.rating !== null && <span className="ml-1.5 text-amber-300">★ {starsLabel(card.rating)}</span>}
                  </p>
                </Polaroid>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/**
 * Profil d'un membre. Pas ami : son pseudo et son top 1 par type. Ami (ou toi, pour voir ce que tes amis voient) :
 * focus, top 3, bibliothèque, notes et critiques, liens vers son calendrier et son bilan, selon ce qu'il partage.
 */
export async function ProfileScreen({ pseudo, searchParams, own = false }: Props & { own?: boolean }) {
  const me = await requirePageUser();
  const ideesBadge = own ? await feedbackBadges(getCloudflareContext().env.DB, me).then((b) => b.mine + b.admin).catch(() => 0) : 0;
  const username = decode(pseudo);
  const query = searchParams;
  const { env } = getCloudflareContext();
  const member = await getMember(env.DB, username);
  if (!member) notFound();
  const { relation, since } = await relationOf(env.DB, me.id, member.id);
  const self = relation === "self";
  const friend = relation === "friend" || self;
  // Ton propre profil a son adresse : /profil (celle d'un autre membre : /amis/<pseudo>).
  if (self && !own) {
    const q = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v ? [[k, v]] : [])));
    redirect(`/profil${q.size ? `?${q}` : ""}`);
  }
  const base = self ? "/profil" : profileHref(member.username);

  const sinceLabel = since ? new Date(since).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }) : null;
  const header = (links?: React.ReactNode) => (
    <section className="monter flex flex-wrap items-center gap-6 pt-2">
      <div className="chaleur-balance bg-neutral-900 px-2.5 pb-2 pt-2.5 shadow-[0_10px_24px_rgb(0_0_0/0.16)]" style={{ animationDuration: "6s" }}>
        <Avatar username={member.username} size={120} round={false} photo={member.avatar} />
        <p className="mt-1.5 max-w-[120px] truncate text-center font-hand text-2xl leading-none">{member.username}</p>
      </div>
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="break-words font-display text-5xl font-black leading-none sm:text-6xl">{self ? "Mon profil" : member.username}</h1>
        <p className="mt-1.5 font-hand text-[26px] leading-tight text-accent">
          {self ? "tel que tes amis te voient" : relation === "friend" ? "un ami à toi" : "membre d'Omnilog"}
        </p>
        {relation === "friend" && sinceLabel && <p className="mt-2 text-sm text-white/60">Amis depuis {sinceLabel}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {links}
        <FriendButton username={member.username} relation={relation} />
      </div>
    </section>
  );

  if (!friend) {
    const tops = await getTops(env.DB, member.id, "other", false);
    return (
      <ChaleurPage width="max-w-5xl">
        {header()}
        <TopsGrid tops={tops} title="Son top 1" />
        <p className="rounded-[14px] border-2 border-dashed border-white/20 p-6 text-center text-white/70">
          {relation === "received"
            ? `${member.username} veut être ton ami : accepte pour voir sa bibliothèque, ses notes et son activité.`
            : relation === "sent"
              ? `Ta demande est envoyée : quand ${member.username} l'aura acceptée, tu verras sa bibliothèque, ses notes et son activité.`
              : `Deviens ami avec ${member.username} pour voir sa bibliothèque, ses notes et son activité.`}
        </p>
      </ChaleurPage>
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

  const tabLink = (active: boolean) =>
    `rounded-full px-[18px] py-2 text-sm ${active ? "bg-neutral-900 font-extrabold shadow-sm" : "font-bold text-white/60 hover:text-white"}`;
  const chip = warmChip;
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
    const { items, more } = await friendReviews(env.DB, member.id, { ratings: privacy.ratings, reviews: privacy.reviews, page, entryId, viewer: self ? null : me.id });
    body = (
      <>
        {entryId && (
          <p className="text-sm text-white/60">
            {items[0] ? <>Sur « {items[0].card.title} » · </> : null}
            <Link href={`${base}?onglet=critiques`} className="font-bold text-accent hover:underline">
              Toutes ses critiques
            </Link>
          </p>
        )}
        {items.length === 0 ? (
          <p className="text-sm text-white/60">Pas encore de note ni de critique.</p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.id} className="flex gap-3 rounded-[18px] bg-neutral-900/70 p-4">
                <Poster card={item.card} className="w-14" />
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  <p>
                    <Link href={ficheHref(item.card.type, item.card.externalId)} className="font-medium hover:underline">
                      {item.card.title}
                    </Link>
                    {item.kind === "season" && item.season !== null && <span className="text-white/60"> · Saison {item.season}</span>}
                  </p>
                  <p className="text-xs text-white/50">
                    {item.rating !== null && <span className="mr-2 font-bold text-amber-300">★ {starsLabel(item.rating)}</span>}
                    {item.loggedAt ? dateLabel(item.loggedAt) : "Sans date"}
                  </p>
                  {item.review && (
                    <SpoilerGate hidden={item.spoiler}>
                      <RichText text={item.review} className="whitespace-pre-line text-white/80" />
                      <CommentThread target={item.id} count={item.comments} />
                    </SpoilerGate>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between text-sm">
          {page > 1 ? (
            <Link href={href({ page: page > 2 ? String(page - 1) : null })} className="font-bold text-accent hover:underline">
              ← Plus récentes
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link href={href({ page: String(page + 1) })} className="font-bold text-accent hover:underline">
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
              <Link
                key={s}
                href={href({ type: TYPE_SLUGS[type], statut: STATUS_SLUGS[s] })}
                scroll={false}
                className={chip(chosen.length === 1 && chosen[0] === s)}
              >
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
  const pill = (primary: boolean) =>
    `inline-flex min-h-10 items-center rounded-full px-4 text-sm font-bold ${primary ? "bg-accent text-[#fff] hover:opacity-90" : "border border-white/25 bg-neutral-900 hover:border-white/50"}`;
  const links = (
    <>
      {self && (
        <Link href="/reglages" className={pill(false)}>
          Ce que je partage
        </Link>
      )}
      {privacy.calendar && (
        <Link href={self ? "/calendrier" : `/calendrier${de}`} className={pill(self)}>
          {self ? "Mon calendrier" : "Son calendrier"}
        </Link>
      )}
      {privacy.bilan && (
        <Link href={self ? "/bilan" : `/bilan${de}`} className={pill(false)}>
          {self ? "Mon bilan" : "Son bilan"}
        </Link>
      )}
    </>
  );
  return (
    <ChaleurPage width="max-w-7xl">
      {self && <ProfileTabs active="profil" badge={ideesBadge} />}
      {header(links)}

      {(focus.length > 0 || MEDIA_TYPES.some((t) => (tops[t]?.length ?? 0) > 0)) && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          {focus.length > 0 && (
            <Panel>
              <Label>En ce moment</Label>
              {/* Ordinateur : rangées de trois ; téléphone : une rangée qui défile. */}
              <ul className="flex gap-3.5 overflow-x-auto px-1 pb-2 pt-1 lg:grid lg:grid-cols-3 lg:overflow-visible">
                {focus.map((card, i) => (
                  <Polaroid key={card.entryId} card={card} index={i} size="w-[6.5rem] shrink-0 sm:w-28 lg:w-auto lg:min-w-0">
                    <p className={`mt-0.5 text-[11px] ${TYPE_TEXT[card.type]}`}>{TYPE_LABELS[card.type]}</p>
                  </Polaroid>
                ))}
              </ul>
            </Panel>
          )}
          <div className={focus.length > 0 ? "" : "lg:col-span-2"}>
            <TopsGrid tops={tops} title="Top 3" />
          </div>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex w-fit max-w-full rounded-full bg-white/[0.08] p-1">
          <Link href={base} scroll={false} className={tabLink(tab === "bibliotheque")}>
            Bibliothèque
          </Link>
          {(privacy.ratings || privacy.reviews) && (
            <Link href={`${base}?onglet=critiques`} scroll={false} className={tabLink(tab === "critiques")}>
              {privacy.ratings && privacy.reviews ? "Notes et critiques" : privacy.ratings ? "Notes" : "Critiques"}
            </Link>
          )}
        </div>
        {body}
      </section>
    </ChaleurPage>
  );
}
