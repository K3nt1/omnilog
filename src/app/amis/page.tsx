import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { FriendButton } from "@/components/friends/FriendButton";
import { listPeople, type Person } from "@/lib/friends";
import { profileHref, type Relation } from "@/lib/friends-shared";
import { requirePageUser } from "@/lib/auth";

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

/** Amis : demandes reçues, amis, demandes envoyées et tous les autres membres. */
export default async function FriendsPage() {
  const me = await requirePageUser();
  const { env } = getCloudflareContext();
  const people = await listPeople(env.DB, me.id);
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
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
          <section key={relation} className="space-y-3">
            <h2 className="text-lg font-semibold">
              {title} <span className="text-sm font-normal text-white/50">{list.length}</span>
            </h2>
            <ul className="space-y-2">
              {list.map((p) => (
                <PersonRow key={p.id} person={p} />
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
