"use client";

import { useAction } from "../useAction";

/** Accepter ou refuser une demande d'accès (administration). */
export function SignupDecision({ id, username }: { id: number; username: string }) {
  const { run, busy, error } = useAction();
  const decide = (action: "approve" | "refuse") => run(action, `/api/admin/demandes/${id}`, { action });
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy !== null} onClick={() => decide("approve")} className="rounded-lg bg-emerald-500 px-3 py-1 text-sm font-medium text-black hover:bg-emerald-400 disabled:opacity-50">
          {busy === "approve" ? "…" : `Accepter ${username}`}
        </button>
        <button type="button" disabled={busy !== null} onClick={() => decide("refuse")} className="rounded-lg bg-white/10 px-3 py-1 text-sm hover:bg-white/20 disabled:opacity-50">
          {busy === "refuse" ? "…" : "Refuser"}
        </button>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
