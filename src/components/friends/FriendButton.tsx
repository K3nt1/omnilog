"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Relation } from "@/lib/friends-shared";

const btn = "rounded-lg px-3 py-1 text-sm disabled:opacity-50";

/** Boutons d'amitié selon le lien : demander, accepter / refuser, annuler, retirer. */
export function FriendButton({ username, relation }: { username: string; relation: Relation }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function act(action: "request" | "accept" | "remove") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/amis/${encodeURIComponent(username)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Action impossible.");
      setConfirmRemove(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (relation === "self") return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {relation === "none" && (
        <button type="button" disabled={busy} onClick={() => act("request")} className={`${btn} bg-sky-500 font-medium text-black hover:bg-sky-400`}>
          + Demander en ami
        </button>
      )}
      {relation === "received" && (
        <>
          <button type="button" disabled={busy} onClick={() => act("accept")} className={`${btn} bg-emerald-500 font-medium text-black hover:bg-emerald-400`}>
            Accepter
          </button>
          <button type="button" disabled={busy} onClick={() => act("remove")} className={`${btn} bg-white/10 hover:bg-white/20`}>
            Refuser
          </button>
        </>
      )}
      {relation === "sent" && (
        <>
          <span className="text-xs text-white/50">Demande envoyée</span>
          <button type="button" disabled={busy} onClick={() => act("remove")} className={`${btn} bg-white/10 hover:bg-white/20`}>
            Annuler
          </button>
        </>
      )}
      {relation === "friend" &&
        (confirmRemove ? (
          <>
            <span className="text-xs text-white/60">Retirer {username} de tes amis ?</span>
            <button type="button" disabled={busy} onClick={() => act("remove")} className={`${btn} bg-red-500/80 text-black hover:bg-red-400`}>
              Retirer
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmRemove(false)} className={`${btn} bg-white/10 hover:bg-white/20`}>
              Non
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmRemove(true)} className={`${btn} bg-white/10 text-white/70 hover:bg-white/20`}>
            ✓ Amis
          </button>
        ))}
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}
