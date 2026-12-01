"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "../useAction";

const field = "w-56 rounded-lg border border-white/15 bg-neutral-900 px-3 py-1.5 text-sm outline-none focus:border-white/40";

/** Choisir ou changer son pseudo. `next` : page ouverte après l'enregistrement (première fois). */
export function UsernameForm({ current, next }: { current: string | null; next?: string }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [value, setValue] = useState(current ?? "");
  const [saved, setSaved] = useState(false);
  const clean = value.trim();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (await run("pseudo", "/api/compte", { username: clean }, "PATCH")) {
      if (next) router.push(next);
      else setSaved(true);
    }
  }

  return (
    <form onSubmit={save} className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={20}
          autoComplete="nickname"
          aria-label="Pseudo"
          placeholder="Ton pseudo"
          className={field}
        />
        <button type="submit" disabled={busy !== null || clean.length < 3 || clean === current} className="rounded-lg bg-sky-500 px-3 py-1.5 font-medium text-black hover:bg-sky-400 disabled:opacity-50">
          {busy ? "…" : next ? "C'est parti" : "Enregistrer"}
        </button>
      </div>
      <p className="text-xs text-white/50">3 à 20 caractères : lettres, chiffres, « _ », « - » ou « . ». Visible par tes amis sur Omnilog.</p>
      {error && <p className="text-red-400">{error}</p>}
      {saved && <p className="text-emerald-400">Pseudo enregistré.</p>}
    </form>
  );
}
