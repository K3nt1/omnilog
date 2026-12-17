"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Relation } from "@/lib/friends-shared";

const btn = "inline-flex min-h-10 items-center rounded-full px-4 text-sm font-bold disabled:opacity-50";

/** Boutons d'amitié selon le lien : demander, accepter / refuser, annuler, retirer. */
/** `showStatus` : « Demande envoyée » à côté du bouton (false là où la ligne l'affiche déjà, comme sur la page Amis). */
export function FriendButton({ username, relation, showStatus = true }: { username: string; relation: Relation; showStatus?: boolean }) {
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
        <button type="button" disabled={busy} onClick={() => act("request")} className={`${btn} bg-accent text-[#fff] hover:opacity-90`}>
          + Demander en ami
        </button>
      )}
      {relation === "received" && (
        <>
          <button type="button" disabled={busy} onClick={() => act("accept")} className={`${btn} bg-accent text-[#fff] hover:opacity-90`}>
            Accepter
          </button>
          <button type="button" disabled={busy} onClick={() => act("remove")} className={`${btn} border border-white/25 hover:border-white/50`}>
            Refuser
          </button>
        </>
      )}
      {relation === "sent" && (
        <>
          {showStatus && <span className="text-xs text-white/50">Demande envoyée</span>}
          <button type="button" disabled={busy} onClick={() => act("remove")} className={`${btn} border border-white/25 hover:border-white/50`}>
            Annuler
          </button>
        </>
      )}
      {relation === "friend" &&
        (confirmRemove ? (
          <>
            <span className="text-xs text-white/60">Retirer {username} de tes amis ?</span>
            <button type="button" disabled={busy} onClick={() => act("remove")} className={`${btn} bg-red-600 text-[#fff] hover:bg-red-500`}>
              Retirer
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmRemove(false)} className={`${btn} border border-white/25 hover:border-white/50`}>
              Non
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmRemove(true)} className={`${btn} border border-white/25 hover:border-white/50`}>
            ✓ Amis
          </button>
        ))}
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}
