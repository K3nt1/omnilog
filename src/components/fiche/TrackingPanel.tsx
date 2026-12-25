"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { EntryPatch, LibraryEntry } from "@/lib/entry";
import { dateLabel, STATUS_ORDER, statusLabel } from "@/lib/labels";
import { statusesFor, type MediaType } from "@/lib/types";
import { isBlankRich, sanitizeRich } from "@/lib/rich-text";
import { RichText } from "../RichText";
import { RichEditor } from "../rich/RichEditor";
import { StarRating } from "./StarRating";

/** « Mon suivi » : statut, favori, note, dates, critique. Chaque changement est enregistré tout de suite. */
export function TrackingPanel({ entry, type }: { entry: LibraryEntry; type: MediaType }) {
  const router = useRouter();
  const [state, setState] = useState(entry);
  // Critique : affichée mise en forme, modifiée dans l'éditeur (gras, italique, souligné, barré).
  const [review, setReview] = useState(entry.review ?? "");
  // Remet l'éditeur à zéro (Annuler, enregistrement).
  const [editorKey, setEditorKey] = useState(0);
  const [editingReview, setEditingReview] = useState(!entry.review);
  // Données relues du serveur (après un visionnage ajouté ou supprimé, une progression…) : le panneau les reprend.
  const [fromServer, setFromServer] = useState(entry);
  if (entry !== fromServer) {
    setFromServer(entry);
    setState(entry);
    if (!editingReview) setReview(entry.review ?? "");
  }
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function save(patch: EntryPatch) {
    const previous = state;
    setState((s) => ({ ...s, ...patch }) as LibraryEntry);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/library/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Enregistrement impossible.");
      startTransition(() => router.refresh()); // dates remplies automatiquement, journal…
    } catch (e) {
      setState(previous);
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  const reviewChanged = sanitizeRich(review) !== sanitizeRich(state.review ?? "");
  const field = "rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-white/40";

  return (
    <section className="rounded-xl bg-white/5 p-4 ring-1 ring-white/10" aria-label="Mon suivi">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-semibold">Mon suivi</h2>
        <span className="text-xs text-white/50">
          {saving ? "Enregistrement…" : error ? <span className="text-rose-400">{error}</span> : `Ajouté le ${dateLabel(state.addedAt)}`}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          value={state.status}
          onChange={(e) => save({ status: e.target.value as LibraryEntry["status"] })}
          aria-label="Statut"
          className={field}
        >
          {STATUS_ORDER.filter((s) => statusesFor(type).includes(s)).map((s) => (
            <option key={s} value={s}>
              {statusLabel(s, type, false, type === "comic" && !entry.followsSeries)}
            </option>
          ))}
        </select>
        {type === "game" && (
          <button
            type="button"
            onClick={() => save({ mastered: !state.mastered })}
            aria-pressed={state.mastered}
            aria-label={state.mastered ? "Masterisé (fini à 100 %) : retirer" : "Marquer comme masterisé (fini à 100 %)"}
            title={state.mastered ? "Masterisé : fini à 100 %" : "Masterisé (fini à 100 %)"}
            className={`${field} ${state.mastered ? "border-amber-400/70 bg-amber-400/15" : "opacity-50 grayscale hover:opacity-100"} hover:bg-white/10`}
          >
            🏆
          </button>
        )}
        {/* Jeu d'un autre statut, mais qu'on aimerait avoir (démo jouée sans l'acheter…) : aussi dans « Envies ». */}
        {type === "game" && state.status !== "wishlist" && (
          <button
            type="button"
            onClick={() => save({ wishlisted: !state.wishlisted })}
            aria-pressed={state.wishlisted}
            title="Aussi dans tes envies, en gardant ce statut (une démo jouée sans acheter le jeu…)"
            className={`${field} ${state.wishlisted ? "border-fuchsia-400/60 bg-fuchsia-500/15 text-fuchsia-200" : "text-white/70"} hover:bg-white/10`}
          >
            {state.wishlisted ? "✓ Aussi dans mes envies" : "+ Aussi dans mes envies"}
          </button>
        )}
        <button
          type="button"
          onClick={() => save({ isFavorite: !state.isFavorite })}
          aria-pressed={state.isFavorite}
          className={`${field} ${state.isFavorite ? "border-rose-400/60 text-rose-300" : "text-white/70"} hover:bg-white/10`}
        >
          {state.isFavorite ? "♥ Favori" : "♡ Ajouter aux favoris"}
        </button>
        <StarRating value={state.rating} onChange={(rating) => save({ rating })} disabled={saving} />
      </div>

      <div className="mt-3 flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-2 text-white/70">
          Début
          <input
            type="date"
            value={state.startedAt?.slice(0, 10) ?? ""}
            onChange={(e) => save({ startedAt: e.target.value || null })}
            className={field}
          />
        </label>
        <label className="flex items-center gap-2 text-white/70">
          Fin
          <input
            type="date"
            value={state.completedAt?.slice(0, 10) ?? ""}
            onChange={(e) => save({ completedAt: e.target.value || null })}
            className={field}
          />
        </label>
      </div>

      {!editingReview && state.review ? (
        <div className="mt-3 text-sm">
          <div className="mb-1 flex items-center justify-between gap-3 text-white/70">
            Critique
            <button type="button" onClick={() => setEditingReview(true)} className="text-xs text-sky-300 hover:underline">
              Modifier
            </button>
          </div>
          <RichText text={state.review} className={`text-white/85 ${expanded ? "" : "line-clamp-4"}`} />
          {state.review.length > 280 && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 text-xs text-white/50 hover:text-white">
              {expanded ? "Réduire" : "Lire tout"}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="mt-3 text-sm text-white/70">
            <p className="mb-1">Critique</p>
            <RichEditor
              value={state.review ?? ""}
              resetKey={editorKey}
              onChange={setReview}
              placeholder="Ce que tu en as pensé…"
              label="Critique"
              minRows={state.review && state.review.length > 300 ? 8 : 3}
              className="text-white"
            />
          </div>
          {(reviewChanged || state.review) && (
            <div className="mt-2 flex gap-2">
              {reviewChanged && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    await save({ review: isBlankRich(review) ? null : review });
                    setEditingReview(isBlankRich(review));
                    setEditorKey((k) => k + 1);
                  }}
                  className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-black hover:bg-white/90 disabled:opacity-50"
                >
                  Enregistrer la critique
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setReview(state.review ?? "");
                  setEditingReview(!state.review);
                  setEditorKey((k) => k + 1);
                }}
                className="rounded-lg px-3 py-1.5 text-sm text-white/60 hover:text-white"
              >
                Annuler
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
