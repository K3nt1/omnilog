import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PageHero, ReseauPage } from "@/components/ambiance/Reseau";
import type { Metadata } from "next";
import { FeedbackForm } from "@/components/account/FeedbackForm";
import { SectionCard } from "@/components/SectionCard";
import { requirePageUser } from "@/lib/auth";
import { FeedbackThread } from "@/components/account/FeedbackThread";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, listMyFeedback, markFeedbackSeen, type FeedbackStatus } from "@/lib/feedback";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Idées et réclamations" };

const STATUS_STYLE: Record<FeedbackStatus, string> = {
  new: "bg-white/10 text-white/80",
  seen: "bg-sky-500/15 text-sky-200",
  done: "bg-emerald-500/15 text-emerald-200",
  declined: "bg-white/5 text-white/50",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/** Idées et réclamations : le formulaire, puis tes envois et leur état. */
export default async function FeedbackPage() {
  const user = await requirePageUser();
  const { env } = getCloudflareContext();
  const mine = await listMyFeedback(env.DB, user.id);
  // Lu : « Nouveau » s'affiche cette fois-ci, la pastille du menu disparaît.
  if (mine.some((f) => f.unread)) await markFeedbackSeen(env.DB, { userId: user.id });
  return (
    <ReseauPage width="max-w-5xl">
      <PageHero title="Idées et réclamations">Une idée pour Omnilog, quelque chose qui ne marche pas, une fiche fausse ? Écris-le ici : l&apos;administrateur est prévenu tout de suite. Tu suis l&apos;état de ton envoi juste à côté, et vous pouvez vous répondre sous chaque envoi.</PageHero>
      <div className="monter grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" style={{ animationDelay: "0.1s" }}>
      <SectionCard title="Nouvel envoi">
        <FeedbackForm />
      </SectionCard>
      <SectionCard title={`Mes envois (${mine.length})`}>
        {mine.length === 0 ? (
          <p className="text-sm text-white/50">Rien encore.</p>
        ) : (
          <ul className="space-y-3">
            {mine.map((f) => (
              <li key={f.id} id={`idee-${f.id}`} className="scroll-mt-24 space-y-2 rounded-lg bg-white/5 p-3 text-sm ring-1 ring-white/10">
                <p className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[f.status]}`}>{FEEDBACK_STATUSES[f.status]}</span>
                  {f.unread && <span className="rounded-full bg-sky-400 px-2 py-0.5 text-xs font-semibold text-black">Nouveau</span>}
                  <span className="text-xs text-white/50">
                    {FEEDBACK_KINDS[f.kind]} · {day(f.createdAt)}
                  </span>
                </p>
                <p className="font-medium">{f.title}</p>
                <p className="whitespace-pre-line text-white/70">{f.message}</p>
                <FeedbackThread id={f.id} messages={f.messages} viewer="author" closed={f.status === "done" || f.status === "declined"} />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      </div>
    </ReseauPage>
  );
}
