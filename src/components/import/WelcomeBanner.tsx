"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** Première connexion (après le choix du pseudo) : explique l'import et propose de passer cette étape. */
export function WelcomeBanner() {
  const welcome = useSyncExternalStore<boolean>(
    noop,
    () => new URLSearchParams(window.location.search).has("bienvenue"),
    () => false,
  );
  if (!welcome) return null;
  return (
    <div className="mb-8 rounded-xl bg-sky-500/10 p-5 ring-1 ring-sky-400/30">
      <h2 className="mb-1 text-xl font-semibold">Bienvenue ! On récupère tes listes ?</h2>
      <p className="text-sm text-white/80">
        Si tu suivais déjà tes films, séries, animés, jeux ou comics ailleurs, importe-les ici : chaque import prend quelques minutes,
        et tu peux en faire un seul, plusieurs, ou aucun. Tu pourras revenir sur cette page quand tu veux (menu ⚙ ou « Plus » → Importer).
      </p>
      <Link href="/" className="mt-3 inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
        Passer cette étape →
      </Link>
    </div>
  );
}
