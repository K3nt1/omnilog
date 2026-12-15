"use client";

// Popup « Nouveautés » : une fois par compte, à la première ouverture après un déploiement (notes de src/lib/nouveautes.ts).
// « ?nouveautes=1 » dans l'adresse la rouvre (dernière version) pour la relire ou la tester.
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import type { ReleaseNotes } from "@/lib/nouveautes";

const noop = () => () => {};

export function NotesBody({ notes }: { notes: ReleaseNotes }) {
  const section = (title: string, items: string[] | undefined) =>
    items && items.length > 0 ? (
      <div className="mt-4">
        <h3 className="text-sm font-semibold">{title}</h3>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-white/80">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    ) : null;
  return (
    <>
      {notes.intro && <p className="mt-2 text-sm text-white/80">{notes.intro}</p>}
      {section("✨ Nouveautés", notes.ajouts)}
      {section("🛠️ Améliorations", notes.ameliorations)}
      {section("🐛 Correctifs", notes.correctifs)}
    </>
  );
}

export function WhatsNew({ unseen, latest }: { unseen: ReleaseNotes[]; latest: ReleaseNotes | null }) {
  const forced = useSyncExternalStore(
    noop,
    () => new URLSearchParams(window.location.search).get("nouveautes") === "1",
    () => false,
  );
  const [closed, setClosed] = useState(false);
  const shown = unseen.length > 0 ? unseen : forced && latest ? [latest] : [];
  if (closed || shown.length === 0) return null;

  const close = () => {
    setClosed(true);
    if (unseen.length > 0) void fetch("/api/compte/nouveautes", { method: "POST" }).catch(() => {});
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nouveautes-titre"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-3 sm:items-center"
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-white/15 bg-neutral-900 text-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/logo.svg" alt="" width={36} height={36} className="h-9 w-9" />
          <div>
            <h2 id="nouveautes-titre" className="font-display text-lg font-bold">
              Quoi de neuf dans Omnilog ?
            </h2>
            <p className="text-xs text-white/60">{shown.length === 1 ? `Version ${shown[0].version}` : `${shown.length} mises à jour depuis ta dernière visite`}</p>
          </div>
        </div>
        <div className="overflow-y-auto px-5 pb-2 pt-1">
          {shown.map((notes) => (
            <section key={notes.version} className="py-3">
              {shown.length > 1 && <h3 className="font-display text-base font-bold">Version {notes.version}</h3>}
              <NotesBody notes={notes} />
            </section>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-white/10 px-5 py-3">
          <button type="button" autoFocus onClick={close} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black hover:bg-white/90">
            C&apos;est noté
          </button>
          <Link href="/nouveautes" onClick={close} className="text-sm text-white/70 hover:text-white">
            Toutes les nouveautés
          </Link>
        </div>
      </div>
    </div>
  );
}
