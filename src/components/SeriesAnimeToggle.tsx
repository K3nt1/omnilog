"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Page Séries : « Afficher aussi mes animés » (mémorisé dans tes réglages). */
export function SeriesAnimeToggle({ initial }: { initial: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);

  async function toggle() {
    const next = !on;
    setOn(next);
    setError(false);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seriesWithAnime: next }),
    }).catch(() => null);
    if (!res?.ok) {
      setOn(!next);
      setError(true);
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <label className={`inline-flex cursor-pointer select-none items-center gap-2 text-sm ${pending ? "opacity-60" : ""}`}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={toggle}
        disabled={pending}
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? "bg-accent" : "bg-white/20"}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[1.125rem]" : "left-0.5"}`} />
      </button>
      <span onClick={toggle}>Afficher aussi mes animés</span>
      {error && <span className="text-xs text-rose-300">Échec, réessaie</span>}
    </label>
  );
}
