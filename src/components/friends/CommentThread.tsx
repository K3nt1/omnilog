"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ReviewComment } from "@/lib/comments";
import { profileHref } from "@/lib/friends-shared";
import { isBlankRich } from "@/lib/rich-text";
import { RichText } from "../RichText";
import { RichEditor } from "../rich/RichEditor";

const MAX = 1000;
const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

const when = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/**
 * Commentaires sous une critique (« l12 » ou « s3 ») : repliés derrière « 💬 N », chargés à l'ouverture.
 * S'ouvre tout seul quand l'adresse vise cette critique (#c-l12, lien d'une notification).
 */
export function CommentThread({ target, count }: { target: string; count: number }) {
  // Ouvert à la main, ou visé par l'adresse.
  const targeted = useSyncExternalStore(subscribeHash, () => window.location.hash === `#c-${target}`, () => false);
  const [opened, setOpen] = useState<boolean | null>(null);
  const open = opened ?? targeted;
  const [comments, setComments] = useState<ReviewComment[] | null>(null);
  const [total, setTotal] = useState(count);
  const [text, setText] = useState("");
  // Remet l'éditeur à zéro après l'envoi.
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || comments) return;
    let alive = true;
    fetch(`/api/commentaires?cible=${target}`)
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as { comments?: ReviewComment[]; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Commentaires indisponibles.");
        if (alive) {
          setComments(json.comments ?? []);
          setTotal(json.comments?.length ?? 0);
        }
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Commentaires indisponibles."));
    return () => {
      alive = false;
    };
  }, [open, comments, target]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (isBlankRich(text)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/commentaires", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cible: target, texte: text }),
      });
      const json = (await res.json().catch(() => ({}))) as { comment?: ReviewComment; error?: string };
      if (!res.ok || !json.comment) throw new Error(json.error ?? "Commentaire non envoyé.");
      setComments((list) => [...(list ?? []), json.comment!]);
      setTotal((n) => n + 1);
      setText("");
      setSent((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Commentaire non envoyé.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    const res = await fetch(`/api/commentaires/${id}`, { method: "DELETE" });
    if (res.ok) {
      setComments((list) => (list ?? []).filter((c) => c.id !== id));
      setTotal((n) => Math.max(0, n - 1));
    }
  }

  return (
    <div id={`c-${target}`} className="scroll-mt-24 text-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-xs text-white/60 hover:text-white">
        💬 {total > 0 ? `${total} commentaire${total > 1 ? "s" : ""}` : "Commenter"}
      </button>
      {open && (
        <div className="mt-2 space-y-2 border-l border-white/10 pl-3">
          {comments === null && !error && <p className="text-xs text-white/40">Chargement…</p>}
          {comments?.map((c) => (
            <div key={c.id} className="space-y-0.5">
              <p className="text-xs text-white/50">
                {c.author ? (
                  <Link href={profileHref(c.author)} className="font-semibold text-sky-300 hover:underline">
                    {c.author}
                  </Link>
                ) : (
                  "Compte supprimé"
                )}{" "}
                · {when(c.createdAt)}
                {c.canDelete && (
                  <button type="button" onClick={() => remove(c.id)} className="ml-2 text-white/40 hover:text-red-300" aria-label="Supprimer ce commentaire">
                    Supprimer
                  </button>
                )}
              </p>
              <RichText text={c.body} className="text-white/80" />
            </div>
          ))}
          {comments !== null && (
            <form onSubmit={send} className="space-y-1.5">
              <RichEditor value="" resetKey={sent} onChange={setText} placeholder="Ton commentaire…" label="Ton commentaire" minRows={2} />
              <div className="flex items-center gap-2">
                <button type="submit" disabled={busy || isBlankRich(text) || text.length > MAX} className="rounded-lg bg-sky-500 px-3 py-1 text-xs font-medium text-black hover:bg-sky-400 disabled:opacity-50">
                  Envoyer
                </button>
                {/* La mise en forme compte dans la limite (elle est gardée avec le texte). */}
                {text.length > MAX - 100 && <span className={`text-xs ${text.length > MAX ? "text-red-400" : "text-white/40"}`}>{MAX - text.length}</span>}
              </div>
            </form>
          )}
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
      )}
    </div>
  );
}
