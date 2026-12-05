import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { ActivityCard } from "@/components/activity/ActivityCard";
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
  ["received", "Demandes reçues"],
  ["friend", "Mes amis"],
  ["sent", "Demandes envoyées"],
  ["none", "Autres membres"],
];

const since = (date: string | null) => (date ? new Date(date).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }) : null);

function PersonRow({ person }: { person: Person }) {
  const friendsSince = person.relation === "friend" ? since(person.since) : null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 ring-1 ring-white/10">
      <div className="min-w-0">
        <Link href={profileHref(person.username)} className="font-medium hover:underline">
          {person.username}
        </Link>
        {friendsSince && <p className="text-xs text-white/50">Amis depuis {friendsSince}</p>}
      </div>
      <FriendButton username={person.username} relation={person.relation} />
    </li>
  );
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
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
  const feed = hasFriends ? await getFeed(env.DB, me.id, { scope: "friends", type, timeZone: timezone, limit: FEED_SIZE, offset: (page - 1) * FEED_SIZE }) : null;
  const feedHref = (t: typeof type, p = 1) => {
    const params = new URLSearchParams();
    if (t) params.set("type", TYPE_SLUGS[t]);
    if (p > 1) params.set("page", String(p));
    const q = params.toString();
    return `/amis${q ? `?${q}` : ""}#activite`;
  };
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs ${active ? "border-white bg-white text-black" : "border-white/15 text-white/75 hover:border-white/40"}`;
  const activity = feed && (
    <section id="activite" className="space-y-3">
      <h2 className="text-lg font-semibold">Activité de mes amis</h2>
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
        <p className="text-sm text-white/50">
          {feed.friendCount === 0 ? "Tes amis ne partagent pas leur activité." : "Rien de récent chez tes amis."}
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {feed.items.map((item) => (
            <li key={item.id}>
              <ActivityCard item={item} showType={type === null} />
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || feed.more) && (
        <div className="flex justify-between text-sm">
          {page > 1 ? (
            <Link href={feedHref(type, page - 1)} className="text-sky-300 hover:underline">
              ← Plus récent
            </Link>
          ) : (
            <span />
          )}
          {feed.more && (
            <Link href={feedHref(type, page + 1)} className="text-sky-300 hover:underline">
              Plus ancien →
            </Link>
          )}
        </div>
      )}
    </section>
  );
  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-3xl font-bold">Amis</h1>
        <p className="flex gap-4 text-sm">
          <Link href={profileHref(me.username ?? "")} className="text-sky-300 hover:underline">
            Mon profil, vu par mes amis
          </Link>
          <Link href="/reglages" className="text-white/60 hover:text-white">
            Ce que je partage
          </Link>
        </p>
      </div>
      {people.length === 0 && <p className="text-white/60">Personne d&apos;autre n&apos;a encore de compte.</p>}
      {SECTIONS.map(([relation, title]) => {
        const list = people.filter((p) => p.relation === relation);
        if (list.length === 0) return null;
        return (
          <Fragment key={relation}>
            {relation === "friend" && activity}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">
                {title} <span className="text-sm font-normal text-white/50">{list.length}</span>
              </h2>
              <ul className="space-y-2">
                {list.map((p) => (
                  <PersonRow key={p.id} person={p} />
                ))}
              </ul>
            </section>
          </Fragment>
        );
      })}
    </main>
  );
}
