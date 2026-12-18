"use client";

import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/feedback";
import { useAction } from "../useAction";

/** Administration : état d'un envoi (les réponses passent par le fil, FeedbackThread). */
export function FeedbackAdmin({ id, status }: { id: number; status: FeedbackStatus }) {
  const { run, busy, error } = useAction();
  const set = (next: FeedbackStatus) => run(next, `/api/admin/idees/${id}`, { status: next }, "PATCH");
  return (
    <div className="space-y-2">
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
