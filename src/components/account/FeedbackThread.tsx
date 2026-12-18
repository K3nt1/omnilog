"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ADMIN_SIGNATURE, MESSAGE_MAX, type FeedbackMessage } from "@/lib/feedback";

const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Fil de réponses d'une idée / réclamation, et « Répondre ». `viewer` : « author » sur /idees (tes messages : « Toi »),
 * « admin » dans Administration (les messages de l'auteur portent son pseudo).
 */
export function FeedbackThread({
  id,
  messages,
  viewer,
  closed = false,
}: {
  id: number;
  messages: FeedbackMessage[];
  viewer: "author" | "admin";
  /** Envoi « Fait » ou « Pas retenu » : répondre le rouvre (auteur). */
  closed?: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/idees/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Envoi impossible.");
      setText("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {messages.length > 0 && (
        <ul className="space-y-2">
          {messages.map((m) => {
            const mine = viewer === "admin" ? m.fromAdmin : !m.fromAdmin;
            const who = m.fromAdmin ? ADMIN_SIGNATURE : viewer === "author" ? "Toi" : (m.author ?? "compte supprimé");
            return (
              <li
                key={m.id}
                className={`max-w-[90%] rounded-lg px-3 py-2 ${mine ? "ml-auto bg-white/10" : "bg-sky-500/10 text-sky-50"}`}
              >
                <p className="mb-0.5 text-xs text-white/50">
                  <span className={m.fromAdmin ? "font-semibold text-sky-200" : "font-semibold"}>{who}</span> · {when(m.createdAt)}
                </p>
                <p className="whitespace-pre-line">{m.body}</p>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MESSAGE_MAX}
          rows={1}
          placeholder={viewer === "author" && closed ? "Répondre (rouvre l'envoi)" : "Répondre…"}
          aria-label="Répondre"
          className="min-h-[2.25rem] flex-1 resize-y rounded-lg border border-white/15 bg-neutral-900 px-3 py-1.5 text-sm outline-none focus:border-white/40"
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || !text.trim()}
          className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-black hover:bg-white/90 disabled:opacity-40"
        >
          {busy ? "…" : "Envoyer"}
        </button>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
