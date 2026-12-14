import Link from "next/link";
import { SpoilerGate } from "../rich/SpoilerGate";
import { NOTE_STATUSES, type ListNote } from "@/lib/comments";
import type { FriendOnWork } from "@/lib/friends";
import { profileHref } from "@/lib/friends-shared";
import { dateLabel, starsLabel, statusLabel } from "@/lib/labels";
import type { MediaType } from "@/lib/types";
import { RichText } from "../RichText";
import { CommentThread } from "./CommentThread";
import { ListNotes } from "./ListNotes";

/**
 * Fiche : tes amis qui ont cette œuvre, leur statut, leur note et leur dernière critique (à commenter), puis
 * « voir ses N critiques » ; sur une watchlist / un backlog / des envies / une œuvre en cours, les petits mots et le tien.
 */
export function FriendsOnWork({ friends, type, notes }: { friends: FriendOnWork[]; type: MediaType; notes: Record<number, ListNote[]> }) {
  if (friends.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 text-xl font-semibold">Mes amis</h2>
      <ul className="space-y-3">
        {friends.map((f) => (
          <li key={f.username} className="space-y-1.5 rounded-lg bg-white/5 p-3 ring-1 ring-white/10">
            <p className="flex flex-wrap items-center gap-x-2 text-sm">
              <Link href={profileHref(f.username)} className="font-semibold text-sky-300 hover:underline">
                {f.username}
              </Link>
              {f.status && <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-white/70">{statusLabel(f.status, type)}</span>}
              {f.rating !== null && <span className="text-xs text-amber-300">★ {starsLabel(f.rating)}</span>}
            </p>
            {f.lastReview && (
              <div className="border-l-2 border-sky-400/40 pl-3 text-sm">
                <p className="text-xs text-white/50">
                  {f.lastReview.season !== null ? `Saison ${f.lastReview.season} · ` : ""}
                  {f.lastReview.rating !== null && <span className="text-amber-300">★ {starsLabel(f.lastReview.rating)} · </span>}
                  {f.lastReview.at ? dateLabel(f.lastReview.at) : "Sans date"}
                </p>
                <SpoilerGate hidden={f.lastReview.spoiler}>
                  <RichText text={f.lastReview.text} className="line-clamp-6 whitespace-pre-line text-white/80" />
                  <div className="mt-1.5">
                    <CommentThread target={f.lastReview.id} count={f.lastReview.comments} />
                  </div>
                </SpoilerGate>
              </div>
            )}
            {(notes[f.entryId]?.length || (f.status && NOTE_STATUSES.includes(f.status))) && (
              <ListNotes entryId={f.entryId} notes={notes[f.entryId] ?? []} owner={f.username} canWrite={f.status !== null && NOTE_STATUSES.includes(f.status)} />
            )}
            {f.reviewCount > (f.lastReview ? 1 : 0) && (
              <Link href={`${profileHref(f.username)}?onglet=critiques&oeuvre=${f.entryId}`} className="inline-block text-xs text-sky-300 hover:underline">
                Voir ses {f.reviewCount} critiques →
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
