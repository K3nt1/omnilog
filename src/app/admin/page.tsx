import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import { SignupDecision } from "@/components/account/SignupDecision";
import { SectionCard } from "@/components/SectionCard";
import { listMembers } from "@/lib/account";
import { accessGroupConfigured } from "@/lib/access-group";
import { requireAdmin } from "@/lib/auth";
import { listSignupRequests } from "@/lib/signup";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administration" };

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Administration : demandes d'accès à décider, comptes. */
export default async function AdminPage() {
  await requireAdmin();
  const { env } = getCloudflareContext();
  const [requests, members] = await Promise.all([listSignupRequests(env.DB), listMembers(env.DB)]);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold">Administration</h1>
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
    </main>
  );
}
