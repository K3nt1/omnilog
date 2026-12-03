"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FEEDBACK_KINDS, type FeedbackKind } from "@/lib/feedback";

const field = "w-full rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-sm outline-none focus:border-white/40";

/** Formulaire « Réclamations et idées ». */
export function FeedbackForm() {
  const router = useRouter();
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      const res = await fetch("/api/idees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, title, message }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Envoi impossible.");
      setTitle("");
      setMessage("");
      setSent(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="space-y-3">
      <div className="flex flex-wrap gap-2 text-sm" role="radiogroup" aria-label="Type">
        {(Object.keys(FEEDBACK_KINDS) as FeedbackKind[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`rounded-full px-3 py-1 ring-1 ${kind === k ? "bg-white text-black ring-white" : "bg-white/5 ring-white/15 hover:bg-white/10"}`}
          >
            {FEEDBACK_KINDS[k]}
          </button>
        ))}
      </div>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={120}
        required
        placeholder={kind === "idea" ? "Ton idée en une phrase" : "Ce qui ne marche pas, en une phrase"}
        aria-label="Titre"
        className={field}
      />
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={4000}
        required
        rows={6}
        placeholder={kind === "idea" ? "Décris ton idée : à quoi elle servirait, où tu la verrais…" : "Sur quelle page, ce que tu as fait, ce qui s'est passé…"}
        aria-label="Message"
        className={field}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy || title.trim().length < 3 || message.trim().length < 5}
          className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-black hover:bg-sky-400 disabled:opacity-50"
        >
          {busy ? "Envoi…" : "Envoyer"}
        </button>
        {sent && <p className="text-sm text-emerald-400">Merci, c&apos;est envoyé ! Tu le retrouves juste en dessous.</p>}
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </form>
  );
}
