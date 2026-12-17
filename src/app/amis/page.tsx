import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { ActivityCard } from "@/components/activity/ActivityCard";
import { Avatar, ChaleurPage, Garland, Handwritten, Label, Panel, TILTS, warmChip } from "@/components/ambiance/Chaleur";
import { FriendButton } from "@/components/friends/FriendButton";
import { getFeed } from "@/lib/activity";
import { listPeople, type Person } from "@/lib/friends";
import { profileHref, type Relation } from "@/lib/friends-shared";
import { TYPE_LABELS, TYPE_SLUGS, typeFromSlug } from "@/lib/labels";
import { getSettings } from "@/lib/settings";
import { MEDIA_TYPES } from "@/lib/types";
import { requirePageUser } from "@/lib/auth";

const FEED_SIZE = 30;

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Amis" };

const SECTIONS: [Relation, string][] = [
  ["received", "Ils veulent être tes amis"],
  ["friend", "Mes amis"],
  ["sent", "Demandes envoyées"],
  ["none", "Autres membres"],
];

const since = (date: string | null) =>
  date
    ? new Date(date).toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;

function PersonRow({ person }: { person: Person }) {
  const friendsSince = person.relation === "friend" ? since(person.since) : null;
  const status = friendsSince
    ? `Amis depuis ${friendsSince}`
    : person.relation === "sent"
      ? "Demande envoyée"
      : person.relation === "received"
        ? "Veut être ton ami"
        : "Membre d'Omnilog";
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-dashed border-white/20 py-2.5 last:border-0">
      <Avatar username={person.username} />
      <div className="min-w-0 flex-1">
        <Handwritten username={person.username} />
        <p className="mt-0.5 text-xs text-white/60">{status}</p>
      </div>
      <FriendButton username={person.username} relation={person.relation} showStatus={false} />
    </li>
  );
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Amis : demandes reçues, activité de tes amis (par type), amis, demandes envoyées et tous les autres membres. */
export default async function FriendsPage({ searchParams }: Props) {
  const me = await requirePageUser();
  const query = await searchParams;
  const type = typeFromSlug(first(query.type));
  const page = Math.max(1, Math.min(50, Number.parseInt(first(query.page) ?? "1", 10) || 1));
  const { env } = getCloudflareContext();
  const [people, { timezone }] = await Promise.all([listPeople(env.DB, me.id), getSettings(env.DB, me.id)]);
  const hasFriends = people.some((p) => p.relation === "friend");
  const feed = hasFriends
    ? await getFeed(env.DB, me.id, {
        scope: "friends",
        type,
        timeZone: timezone,
        limit: FEED_SIZE,
        offset: (page - 1) * FEED_SIZE,
      })
    : null;
  const feedHref = (t: typeof type, p = 1) => {
    const params = new URLSearchParams();
    if (t) params.set("type", TYPE_SLUGS[t]);
    if (p > 1) params.set("page", String(p));
    const q = params.toString();
    return `/amis${q ? `?${q}` : ""}#activite`;
  };
  const chip = warmChip;
  const activity = feed && (
    <section id="activite" className="space-y-4">
      <Label>Quoi de neuf</Label>
      <nav className="flex flex-wrap gap-2" aria-label="Type">
        <Link href={feedHref(null)} scroll={false} className={chip(type === null)}>
          Tout
        </Link>
        {MEDIA_TYPES.map((t) => (
          <Link key={t} href={feedHref(t)} scroll={false} className={chip(type === t)}>
            {TYPE_LABELS[t]}
          </Link>
        ))}
      </nav>
      {feed.items.length === 0 ? (
        <p className="rounded-[14px] border-2 border-dashed border-white/20 p-4 text-sm text-white/60">
          {feed.friendCount === 0 ? "Tes amis ne partagent pas leur activité." : "Rien de récent chez tes amis."}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-[18px] sm:grid-cols-2">
          {feed.items.map((item, i) => (
            <li key={item.id} className={item.kind === "add" ? "sm:col-span-2" : ""}>
              <ActivityCard item={item} showType={type === null} tilt={TILTS[i % TILTS.length]} />
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || feed.more) && (
        <div className="flex justify-between text-sm">
          {page > 1 ? (
            <Link href={feedHref(type, page - 1)} className="font-bold text-accent hover:underline">
              ← Plus récent
            </Link>
          ) : (
            <span />
          )}
          {feed.more && (
            <Link href={feedHref(type, page + 1)} className="font-bold text-accent hover:underline">
              Plus ancien →
            </Link>
          )}
        </div>
      )}
    </section>
  );
  const friends = people.filter((p) => p.relation === "friend");
  const received = people.filter((p) => p.relation === "received").length;
  return (
    <ChaleurPage>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="monter min-w-0 flex-1 basis-80 pt-4">
          <h1 className="font-display text-6xl font-black leading-none sm:text-7xl">Amis</h1>
          <p className="mt-1.5 font-hand text-[28px] leading-tight text-accent sm:text-3xl">ce que regardent, lisent et jouent tes potes</p>
          {received > 0 && (
            <p className="mt-3 text-white/70">
              {received} demande{received > 1 ? "s" : ""} t&apos;attend
              {received > 1 ? "ent" : ""}.
            </p>
          )}
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold">
            <Link href={profileHref(me.username ?? "")} className="text-accent hover:underline">
              Mon profil, vu par mes amis
            </Link>
            <Link href="/reglages" className="text-white/60 hover:text-white">
              Ce que je partage
            </Link>
          </p>
        </div>
        <Garland usernames={friends.map((p) => p.username)} />
      </div>
      {people.length === 0 && <p className="text-white/60">Personne d&apos;autre n&apos;a encore de compte.</p>}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {activity || (
            <p className="rounded-[14px] border-2 border-dashed border-white/20 p-5 text-white/70">
              Quand tu auras des amis, tu verras ici ce qu&apos;ils regardent, lisent et jouent.
            </p>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-4">
          {SECTIONS.map(([relation, title]) => {
            const list = people.filter((p) => p.relation === relation);
            if (list.length === 0) return null;
            return (
              <Panel key={relation} highlight={relation === "received"}>
                <Label>
                  {title} <span className="font-bold normal-case tracking-normal opacity-70">{list.length}</span>
                </Label>
                <ul>
                  {list.map((p) => (
                    <PersonRow key={p.id} person={p} />
                  ))}
                </ul>
              </Panel>
            );
          })}
        </aside>
      </div>
    </ChaleurPage>
  );
}
