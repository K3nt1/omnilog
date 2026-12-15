"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ListNote } from "@/lib/comments";
import { profileHref } from "@/lib/friends-shared";
import { isBlankRich } from "@/lib/rich-text";
import { RichText } from "../RichText";
import { RichEditor } from "../rich/RichEditor";

const MAX = 500;
const when = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/**
 * Petits mots sur une œuvre de watchlist / backlog / envies, ou en cours : visibles par son propriétaire et tous ses amis.
 * `entryId` + `owner` : tu peux écrire le tien (sur l'œuvre d'un ami) ; sans `owner` : c'est ton œuvre.
 */
export function ListNotes({ entryId, notes, owner, canWrite }: { entryId: number; notes: ListNote[]; owner?: string; canWrite: boolean }) {
  const router = useRouter();
  const mine = notes.find((n) => n.mine);
  const [text, setText] = useState(mine?.body ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(value: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/petits-mots", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId, texte: value }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Petit mot non enregistré.");
      setEditing(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Petit mot non enregistré.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    setBusy(true);
    const res = await fetch(`/api/petits-mots/${id}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) {
      if (id === mine?.id) setText("");
      router.refresh();
    }
  }

  const others = notes.filter((n) => !n.mine || !canWrite || !editing);
  if (notes.length === 0 && !canWrite) return null;

  return (
    <div className="space-y-2 text-sm">
      {others.map((n) => (
        <div key={n.id} className="rounded-lg bg-amber-400/10 px-3 py-2 ring-1 ring-amber-300/20">
          <p className="text-xs text-white/50">
            ✉️{" "}
            {n.author ? (
              <Link href={profileHref(n.author)} className="font-semibold text-amber-200 hover:underline">
                {n.mine ? "Toi" : n.author}
              </Link>
            ) : (
              "Compte supprimé"
            )}{" "}
            · {when(n.updatedAt)}
            {n.mine && canWrite && (
              <button type="button" onClick={() => setEditing(true)} className="ml-2 text-white/40 hover:text-white">
                Modifier
              </button>
            )}
            {n.canDelete && (
              <button type="button" disabled={busy} onClick={() => remove(n.id)} className="ml-2 text-white/40 hover:text-red-300">
                Retirer
              </button>
            )}
          </p>
          <RichText text={n.body} className="text-white/85" />
        </div>
      ))}
      {canWrite && (!mine || editing) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(text);
          }}
          className="space-y-1.5"
        >
          <RichEditor
            value={mine?.body ?? ""}
            resetKey={editing ? "modif" : "nouveau"}
            onChange={setText}
            minRows={2}
            placeholder={owner ? `Un petit mot pour ${owner} : « Tu vas adorer », « Commence par la saison 2 »…` : "Ton petit mot…"}
            label={owner ? `Petit mot pour ${owner}` : "Petit mot"}
          />
          {text.length > MAX && <p className="text-xs text-red-400">Un peu trop long ({text.length - MAX} caractères de trop, mise en forme comprise).</p>}
          <div className="flex items-center gap-2">
            <button type="submit" disabled={busy || isBlankRich(text) || text.length > MAX} className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-medium text-black hover:bg-amber-300 disabled:opacity-50">
              {mine ? "Enregistrer" : "Laisser un petit mot"}
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setText(mine?.body ?? "");
                }}
                className="rounded-lg bg-white/10 px-3 py-1 text-xs hover:bg-white/20"
              >
                Annuler
              </button>
            )}
            {owner && <span className="text-xs text-white/40">Visible par {owner} et ses amis.</span>}
          </div>
        </form>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
