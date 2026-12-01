"use client";

import { useState } from "react";

/** Suppression du compte : il faut écrire son pseudo pour confirmer. */
export function DeleteAccount({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/compte/supprimer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm }) });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Suppression impossible.");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Suppression impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="text-sm">
        Ton compte et tes données sont supprimés. Merci d&apos;être passé !{" "}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- déconnexion Cloudflare Access, hors de Next.js */}
        <a href="/cdn-cgi/access/logout" className="text-sky-300 hover:underline">
          Se déconnecter
        </a>
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-red-500/15 px-3 py-1.5 text-sm text-red-300 ring-1 ring-red-500/30 hover:bg-red-500/25">
        Supprimer mon compte…
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-lg bg-red-500/10 p-3 text-sm ring-1 ring-red-500/30">
      <p>
        Ta bibliothèque, ton journal, tes critiques, tes rappels et tes réglages seront <strong>supprimés définitivement</strong>, et tu
        n&apos;auras plus accès à Omnilog. Les œuvres que tu as ajoutées à la main restent pour ceux qui les ont. Pense à exporter tes
        données avant.
      </p>
      <p>
        Écris <strong>{username}</strong> pour confirmer :
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Ton pseudo" className="w-56 rounded-lg border border-white/15 bg-neutral-900 px-3 py-1.5 outline-none focus:border-white/40" />
        <button type="button" disabled={busy || confirm.trim().toLowerCase() !== username.toLowerCase()} onClick={remove} className="rounded-lg bg-red-500 px-3 py-1.5 font-medium text-black hover:bg-red-400 disabled:opacity-50">
          {busy ? "…" : "Supprimer définitivement"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">
          Annuler
        </button>
      </div>
      {error && <p className="text-red-400">{error}</p>}
    </div>
  );
}
