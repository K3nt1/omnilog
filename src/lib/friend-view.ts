// Pages vues « en tant qu'ami » (?de=pseudo) : le compte existe, vous êtes amis, et il partage cet élément.
import { redirect } from "next/navigation";
import { getMember, getPrivacy, relationOf, type Member } from "./friends";
import type { Privacy } from "./friends-shared";
import type { UserId } from "./user";

export interface FriendView {
  member: Member;
  privacy: Privacy;
}

/**
 * Ce qu'il faut pour montrer un élément d'un ami ; null s'il n'existe pas, n'est pas ton ami ou ne le partage pas.
 * Ton propre pseudo renvoie vers ta page (`selfHref`).
 */
export async function friendView(db: D1Database, me: UserId, username: string, key: keyof Privacy, selfHref?: string): Promise<FriendView | null> {
  const member = await getMember(db, username);
  if (!member) return null;
  if (member.id === me) {
    if (selfHref) redirect(selfHref);
    return null;
  }
  const { relation } = await relationOf(db, me, member.id);
  if (relation !== "friend") return null;
  const privacy = await getPrivacy(db, member.id);
  return privacy[key] ? { member, privacy } : null;
}
