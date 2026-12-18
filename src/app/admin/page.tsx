import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PageHero, ReseauPage } from "@/components/ambiance/Reseau";
import type { Metadata } from "next";
import { SignupDecision } from "@/components/account/SignupDecision";
import { SectionCard } from "@/components/SectionCard";
import { listMembers } from "@/lib/account";
import { reasonLabel, usageByMonth, usageSince, type UsageRow } from "@/lib/api-usage";
import { accessGroupConfigured } from "@/lib/access-group";
import { requireAdmin } from "@/lib/auth";
import { listSignupRequests } from "@/lib/signup";
import { FeedbackAdmin } from "@/components/account/FeedbackAdmin";
import { FeedbackThread } from "@/components/account/FeedbackThread";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, listAllFeedback, markFeedbackSeen } from "@/lib/feedback";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administration" };

const USAGE_DAYS = 30;
const number = (n: number) => n.toLocaleString("fr-FR");

/** Appels groupés par compte : total, puis par raison et par source. */
function byAccount(rows: UsageRow[]) {
  const accounts = new Map<number, { name: string; total: number; reasons: Map<string, number>; sources: Map<string, number> }>();
  for (const r of rows) {
    const a = accounts.get(r.userId) ?? { name: r.name, total: 0, reasons: new Map(), sources: new Map() };
    a.total += r.calls;
    a.reasons.set(r.reason, (a.reasons.get(r.reason) ?? 0) + r.calls);
    a.sources.set(r.source, (a.sources.get(r.source) ?? 0) + r.calls);
    accounts.set(r.userId, a);
  }
  const sorted = (m: Map<string, number>) => [...m].sort((x, y) => y[1] - x[1]);
  return [...accounts.values()].sort((x, y) => y.total - x.total).map((a) => ({ ...a, reasons: sorted(a.reasons), sources: sorted(a.sources) }));
}

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Administration : demandes d'accès à décider, comptes. */
export default async function AdminPage() {
  await requireAdmin();
  const { env } = getCloudflareContext();
  const [requests, members, usage, months, feedback] = await Promise.all([
    listSignupRequests(env.DB),
    listMembers(env.DB),
    usageSince(env.DB, USAGE_DAYS),
    usageByMonth(env.DB),
    listAllFeedback(env.DB),
  ]);
  // Lu : « Nouvelle réponse » s'affiche cette fois-ci, la pastille du menu disparaît.
  if ([...feedback.open, ...feedback.closed].some((f) => f.unread)) await markFeedbackSeen(env.DB, "admin");
  return (
    <ReseauPage width="max-w-4xl">
      <PageHero kicker="Administration" title="Admin">Demandes d&apos;accès, membres, consommation des API et idées reçues.</PageHero>
      <div className="monter space-y-4" style={{ animationDelay: "0.1s" }}>
      <SectionCard title={`Demandes d'accès en attente (${requests.pending.length})`}>
        {env.SIGNUP_URL && (
          <p className="text-sm text-white/70">
            Page à envoyer à tes amis :{" "}
            <a href={env.SIGNUP_URL} target="_blank" rel="noreferrer" className="break-all text-sky-300 hover:underline">
              {env.SIGNUP_URL}
            </a>
          </p>
        )}
        {!accessGroupConfigured(env) && (
          <p className="rounded-lg bg-amber-500/10 p-2 text-sm text-amber-200 ring-1 ring-amber-500/30">
            Secrets CF_API_TOKEN, CF_ACCOUNT_ID ou ACCESS_GROUP_ID manquants : accepter une demande échouera.
          </p>
        )}
        {requests.pending.length === 0 ? (
          <p className="text-sm text-white/50">Aucune demande en attente.</p>
        ) : (
          <ul className="space-y-3">
            {requests.pending.map((r) => (
              <li key={r.id} className="space-y-2 rounded-lg bg-white/5 p-3 ring-1 ring-white/10">
                <p className="text-sm">
                  <strong>{r.username}</strong> · {r.email} · <span className="text-white/50">{day(r.createdAt)}</span>
                </p>
                {r.message && <p className="whitespace-pre-line text-sm text-white/70">« {r.message} »</p>}
                <SignupDecision id={r.id} username={r.username} />
              </li>
            ))}
          </ul>
        )}
        {requests.decided.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-white/60">Dernières décisions</summary>
            <ul className="mt-2 space-y-1 text-white/70">
              {requests.decided.map((r) => (
                <li key={r.id}>
                  {r.status === "approved" ? "✅" : "✖"} {r.username} · {r.email} · {day(r.decidedAt)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </SectionCard>
      <section id="idees" className="scroll-mt-20">
        <SectionCard title={`Idées et réclamations à traiter (${feedback.open.length})`}>
          {feedback.open.length === 0 ? (
            <p className="text-sm text-white/50">Rien à traiter.</p>
          ) : (
            <ul className="space-y-3">
              {feedback.open.map((f) => (
                <li key={f.id} id={`idee-${f.id}`} className="scroll-mt-24 space-y-2 rounded-lg bg-white/5 p-3 text-sm ring-1 ring-white/10">
                  <p className="text-xs text-white/50">
                    {FEEDBACK_KINDS[f.kind]} · {f.author ?? "compte supprimé"} · {day(f.createdAt)} · {FEEDBACK_STATUSES[f.status]}
                    {f.unread && <span className="ml-2 rounded-full bg-sky-400 px-2 py-0.5 font-semibold text-black">Nouvelle réponse</span>}
                  </p>
                  <p className="font-medium">{f.title}</p>
                  <p className="whitespace-pre-line text-white/70">{f.message}</p>
                  <FeedbackThread id={f.id} messages={f.messages} viewer="admin" />
                  <FeedbackAdmin id={f.id} status={f.status} />
                </li>
              ))}
            </ul>
          )}
          {feedback.closed.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-white/60">Déjà traités</summary>
              <ul className="mt-2 space-y-2 text-white/70">
                {feedback.closed.map((f) => (
                  <li key={f.id} id={`idee-${f.id}`}>
                    <details>
                      <summary className="cursor-pointer">
                        {FEEDBACK_STATUSES[f.status]} · {f.title} · {f.author ?? "compte supprimé"}
                        {f.messages.length > 0 && ` · ${f.messages.length} réponse${f.messages.length > 1 ? "s" : ""}`}
                      </summary>
                      <div className="mt-2 space-y-2 rounded-lg bg-white/5 p-3 text-white">
                        <p className="whitespace-pre-line text-white/70">{f.message}</p>
                        <FeedbackThread id={f.id} messages={f.messages} viewer="admin" />
                        <FeedbackAdmin id={f.id} status={f.status} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </SectionCard>
      </section>
      <SectionCard title={`Consommation des API (${USAGE_DAYS} derniers jours)`}>
        <p className="text-xs text-white/50">
          Vrais appels à TMDB, IGDB, MyAnimeList, Comic Vine, MangaDex et AniList (les fiches déjà en cache ne comptent pas). Détail par
          jour gardé 3 mois, puis totaux par mois.
        </p>
        {usage.length === 0 ? (
          <p className="text-sm text-white/50">Aucun appel enregistré.</p>
        ) : (
          <ul className="space-y-3">
            {byAccount(usage).map((a) => (
              <li key={a.name} className="space-y-1 rounded-lg bg-white/5 p-3 text-sm ring-1 ring-white/10">
                <p>
                  <strong>{a.name}</strong> · {number(a.total)} appel{a.total > 1 ? "s" : ""}
                </p>
                <p className="text-white/70">{a.reasons.map(([r, n]) => `${reasonLabel(r)} ${number(n)}`).join(" · ")}</p>
                <p className="text-xs text-white/50">{a.sources.map(([s, n]) => `${s} ${number(n)}`).join(" · ")}</p>
              </li>
            ))}
          </ul>
        )}
        {months.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-white/60">Par mois</summary>
            <ul className="mt-2 space-y-1 text-white/70">
              {[...new Set(months.map((m) => m.month))].map((month) => (
                <li key={month}>
                  <strong>{month}</strong> :{" "}
                  {months
                    .filter((m) => m.month === month)
                    .map((m) => `${m.name} ${number(m.calls)}`)
                    .join(" · ")}
                </li>
              ))}
            </ul>
          </details>
        )}
      </SectionCard>
      <SectionCard title={`Comptes (${members.length})`}>
        <ul className="space-y-1 text-sm">
          {members.map((m) => (
            <li key={m.id}>
              <strong>{m.username ?? "(pseudo pas encore choisi)"}</strong>
              {m.isAdmin && " · admin"} · {m.email ?? "email noté à la première connexion"} · {m.entries} œuvre{m.entries > 1 ? "s" : ""} · depuis le{" "}
              {day(m.createdAt)}
            </li>
          ))}
        </ul>
      </SectionCard>
      </div>
    </ReseauPage>
  );
}
