"use client";

import { useState } from "react";
import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/feedback";
import { useAction } from "../useAction";

/** Administration : état d'un envoi et mot de réponse (visible par son auteur). */
export function FeedbackAdmin({ id, status, reply }: { id: number; status: FeedbackStatus; reply: string | null }) {
  const { run, busy, error } = useAction();
  const [text, setText] = useState(reply ?? "");
  const set = (next: FeedbackStatus) => run(next, `/api/admin/idees/${id}`, { status: next, reply: text.trim() || null }, "PATCH");
  return (
    <div className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={2}
        placeholder="Un mot de réponse (facultatif, visible par l'auteur)"
        aria-label="Réponse"
        className="w-full rounded-lg border border-white/15 bg-neutral-900 px-3 py-1.5 text-sm outline-none focus:border-white/40"
      />
      <div className="flex flex-wrap gap-2">
        {(Object.keys(FEEDBACK_STATUSES) as FeedbackStatus[]).map((s) => (
          <button
            key={s}
            type="button"
            disabled={busy !== null}
            onClick={() => set(s)}
            className={`rounded-lg px-3 py-1 text-sm disabled:opacity-50 ${s === status ? "bg-white text-black" : "bg-white/10 hover:bg-white/20"}`}
          >
            {busy === s ? "…" : FEEDBACK_STATUSES[s]}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
