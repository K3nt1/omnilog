"use client";

import { useState } from "react";
import { PRIVACY_KEYS, PRIVACY_LABELS, type Privacy } from "@/lib/friends-shared";

/** Réglages : ce que tes amis voient (un interrupteur par élément, enregistré tout de suite). */
export function PrivacySettings({ initial }: { initial: Privacy }) {
  const [privacy, setPrivacy] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function toggle(key: keyof Privacy) {
    const next = { ...privacy, [key]: !privacy[key] };
    setPrivacy(next);
    setError(null);
    try {
      const res = await fetch("/api/compte/partage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: next[key] }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setPrivacy(privacy);
      setError("Réglage non enregistré : réessaie.");
    }
  }

  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        {PRIVACY_KEYS.map((key) => (
          <li key={key}>
            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" checked={privacy[key]} onChange={() => toggle(key)} className="h-4 w-4 accent-sky-500" />
              {PRIVACY_LABELS[key]}
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs text-white/50">
        Ton top 3 de chaque type est toujours visible (le top 1 par tous les comptes, le top 3 par tes amis). Pour cacher une œuvre en
        particulier, ouvre sa fiche : « Masquer à mes amis ».
      </p>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
