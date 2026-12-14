"use client";

// Critique « spoiler » d'un ami qui en est plus loin que toi : une alerte d'abord, le texte (et ses commentaires) au clic.
import { useState } from "react";

export function SpoilerGate({ hidden, children, compact = false }: { hidden: boolean; children: React.ReactNode; compact?: boolean }) {
  const [shown, setShown] = useState(false);
  if (!hidden || shown) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className={`flex w-full items-center gap-2 rounded-lg border border-dashed border-amber-400/50 bg-amber-400/10 text-left text-amber-200 hover:bg-amber-400/15 ${compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2.5 text-sm"}`}
    >
      <span aria-hidden="true">⚠️</span>
      <span>
        <strong>Attention spoiler !</strong> Clique pour voir la critique.
      </span>
    </button>
  );
}
