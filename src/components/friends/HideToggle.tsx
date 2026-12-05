"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Fiche : masquer l'œuvre à tes amis (visible de toi seul, partout), ou la partager de nouveau. */
export function HideToggle({ entryId, hidden }: { entryId: number; hidden: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(hidden);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      const res = await fetch(`/api/library/${entryId}/masquer`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden: !value }),
      });
      if (res.ok) {
        setValue(!value);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={toggle}
      title={value ? "Seul toi vois cette œuvre : ni ton activité, ni ton profil, ni ta note n'en parlent à tes amis." : "Cacher cette œuvre à tes amis, partout."}
      className={`rounded-lg px-3 py-1.5 text-sm disabled:opacity-50 ${value ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30" : "bg-white/10 text-white/80 hover:bg-white/20"}`}
    >
      {value ? "🙈 Masquée à mes amis" : "🙈 Masquer à mes amis"}
    </button>
  );
}
