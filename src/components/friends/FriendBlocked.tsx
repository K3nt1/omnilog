import Link from "next/link";
import { profileHref } from "@/lib/friends-shared";

/** Élément d'un compte qu'on ne peut pas voir : pas ami, ou pas partagé. */
export function FriendBlocked({ username, what }: { username: string; what: string }) {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-16 text-center">
      <p className="text-4xl">🔒</p>
      <h1 className="text-2xl font-bold">Pas visible</h1>
      <p className="text-white/70">
        Tu ne peux pas voir {what} : vous n&apos;êtes pas amis, ou ce compte ne le partage pas.
      </p>
      <p className="flex justify-center gap-4 text-sm">
        <Link href={profileHref(username)} className="text-sky-300 hover:underline">
          Voir le profil de {username}
        </Link>
        <Link href="/amis" className="text-sky-300 hover:underline">
          Tous les membres
        </Link>
      </p>
    </main>
  );
}
