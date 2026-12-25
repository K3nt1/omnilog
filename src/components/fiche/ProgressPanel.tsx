"use client";

import { useState } from "react";
import type { LibraryEntry } from "@/lib/entry";
import { clockLabel, durationLabel, issueLabel, positionLine, statusLabel } from "@/lib/labels";
import type { MediaType, SeasonInfo } from "@/lib/types";
import { useAction } from "../useAction";
import { DateInput, datedBody } from "./DateInput";
import { PositionWheels } from "./PositionWheels";

/** « 1:12:30 », « 72:30 » ou « 45 » (minutes) → secondes ; null si illisible. */
export function parseClock(value: string): number | null {
  const parts = value.trim().split(":").map((p) => Number(p));
  if (parts.length === 0 || parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  if (parts.length === 1) return Math.round(parts[0] * 60);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

const today = () => new Date().toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, "0");
const field = "rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm outline-none focus:border-white/40";
const primary = "rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-black hover:bg-white/90 disabled:opacity-50";
const secondary = "rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-50";

interface Props {
  entry: LibraryEntry;
  type: MediaType;
  seasons: SeasonInfo[];
  totalEpisodes: number | null;
  totalChapters: number | null;
  totalVolumes: number | null;
}

/** « Ma progression » sur la fiche : avancer, mettre en pause, enregistrer une session, terminer, annuler, focus. */
export function ProgressPanel({ entry, type, seasons, totalEpisodes, totalChapters, totalVolumes }: Props) {
  const { run, busy, error } = useAction();
  const url = `/api/library/${entry.id}/progress`;
  const act = (id: string, body: Record<string, unknown>) => run(id, url, body);
  const [date, setDate] = useState(today());
  const [pause, setPause] = useState(entry.pauseSeconds !== null ? clockLabel(entry.pauseSeconds) : "");
  const [page, setPage] = useState(entry.pausePage ? String(entry.pausePage) : "");
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  // Temps de jeu total corrigé à la main (« 2:34 » ou « 154 »).
  const [total, setTotal] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const regular = seasons.filter((s) => s.seasonNumber > 0 && s.episodeCount > 0);
  // « Cocher un tome entier » : un tome précis (par défaut le tome en cours).
  const [checkVolume, setCheckVolume] = useState(String(entry.currentVolume ?? 1));

  // Jeu « Joué » : fini sans être terminé, affiché comme une œuvre finie.
  const done = entry.status === "completed" || entry.status === "played";
  const dateField = <DateInput value={date} onChange={setDate} />;
  // Date choisie, ou « sans date ».
  const dated = datedBody(date);
  // Comic en numéros isolés : pas de position ni de prochain numéro, la lecture se coche dans la liste des numéros.
  const isolated = type === "comic" && !entry.followsSeries;
  const toggleFollow = () => run("follow", `/api/library/${entry.id}`, { followsSeries: !entry.followsSeries }, "PATCH");

  // Ce que « ✓ » valide ensuite.
  const next =
    type === "tv"
      ? `S${pad(entry.currentSeason ?? 1)}E${pad(entry.currentEpisode ?? 1)}`
      : type === "anime"
        ? `épisode ${entry.currentEpisode ?? 1}${totalEpisodes ? ` / ${totalEpisodes}` : ""}`
        : type === "manga"
          ? `chapitre ${(entry.currentChapter ?? 1).toLocaleString("fr-FR")}${totalChapters ? ` / ${totalChapters}` : ""}`
          : type === "comic"
            ? `${issueLabel(entry.currentChapter ?? 1)}${totalChapters ? ` / ${totalChapters}` : ""}`
            : null;
  const reading = type === "manga" || type === "comic";

  const savePause = () => {
    if (reading) {
      const p = Number(page);
      if (Number.isInteger(p) && p > 0) act("pause", { kind: "pause", page: p });
      return;
    }
    const seconds = parseClock(pause);
    if (seconds !== null) act("pause", { kind: "pause", seconds });
  };

  return (
    <section id="progression" className="scroll-mt-20 rounded-xl bg-white/5 p-4 ring-1 ring-white/10" aria-label="Ma progression">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          Ma progression{" "}
          <span className="text-sm font-normal text-sky-300">
            {isolated
              ? entry.issuesRead > 0
                ? `${statusLabel("completed", type, false, true)} · ${entry.issuesRead} numéro${entry.issuesRead > 1 ? "s" : ""}`
                : "Aucun numéro lu"
              : done
                ? statusLabel(entry.status, type)
                : positionLine({ ...entry, type })}
          </span>
        </h2>
        <div className="flex flex-wrap gap-2">
          {entry.canUndo && (
            <button type="button" onClick={() => act("undo", { kind: "undo" })} disabled={busy !== null} className={secondary}>
              {busy === "undo" ? "…" : "↶ Annuler la dernière progression"}
            </button>
          )}
          {type === "comic" && (
            <button type="button" onClick={toggleFollow} disabled={busy !== null} className={secondary} title="Série suivie : position, prochain numéro, sorties. Numéros isolés : numéros achetés au détail ou lus dans un recueil.">
              {busy === "follow" ? "…" : entry.followsSeries ? "Passer en numéros isolés" : "📚 Je suis cette série"}
            </button>
          )}
          {!done && !isolated && (
            <button
              type="button"
              onClick={() => run("focus", `/api/library/${entry.id}/focus`, { focus: !entry.isFocus })}
              disabled={busy !== null}
              className={`${secondary} ${entry.isFocus ? "ring-1 ring-sky-400/60" : ""}`}
            >
              {busy === "focus" ? "…" : entry.isFocus ? "🎯 En ce moment · retirer" : "🎯 Mettre en focus"}
            </button>
          )}
        </div>
      </div>

      {isolated && (
        <p className="text-sm text-white/60">
          Numéros isolés : coche ceux que tu as lus dans la liste des numéros. Si tu lis la série en entier, passe-la en « Je suis cette série »
          pour retrouver où tu en es, le prochain numéro et les sorties.
        </p>
      )}

      {!done && !isolated && next && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => act("step", { kind: reading ? "chapter" : "episode", ...dated })}
            disabled={busy !== null}
            className={primary}
          >
            {busy === "step" ? "…" : `✓ ${reading ? "Lu" : "Vu"} : ${next}`}
          </button>
          {dateField}
          <button type="button" onClick={() => setEditing((v) => !v)} className="text-xs text-sky-300 hover:underline">
            {editing ? "Fermer" : type === "manga" ? "Changer de tome / chapitre" : type === "comic" ? "Changer de numéro" : "Changer d'épisode"}
          </button>
        </div>
      )}

      {/* Manga : tome en cours, tome lu (le chapitre suit quand MangaDex connaît le tome). */}
      {!done && type === "manga" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => act("volume", { kind: "volume", ...dated })}
            disabled={busy !== null}
            className={secondary}
          >
            {busy === "volume" ? "…" : `✓ Tome ${entry.currentVolume ?? 1}${totalVolumes ? ` / ${totalVolumes}` : ""} lu`}
          </button>
          <span className="text-white/50">ou cocher le tome</span>
          <input
            type="number"
            min={1}
            max={totalVolumes ?? undefined}
            value={checkVolume}
            onChange={(e) => setCheckVolume(e.target.value)}
            className={`${field} w-20`}
            aria-label="Tome lu"
          />
          <button
            type="button"
            disabled={busy !== null || !(Number(checkVolume) >= 1)}
            onClick={() => act("checkVolume", { kind: "volume", volume: Math.floor(Number(checkVolume)), ...dated })}
            className={secondary}
          >
            {busy === "checkVolume" ? "…" : "✓ Lu"}
          </button>
        </div>
      )}

      {!done && editing && (
        <PositionWheels
          entry={entry}
          type={type}
          seasons={regular}
          totalEpisodes={totalEpisodes}
          totalChapters={totalChapters}
          totalVolumes={totalVolumes}
          busy={busy !== null}
          onSave={async (position) => {
            if (await act("position", { kind: "position", ...position })) setEditing(false);
          }}
        />
      )}

      {/* Pause : film / épisode (minutage) ou page (manga, comic). */}
      {!done && !isolated && type !== "game" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-white/70">⏸ {reading ? "Page" : "Pause à"}</span>
          {reading ? (
            <input type="number" min={1} value={page} onChange={(e) => setPage(e.target.value)} placeholder="12" className={`${field} w-24`} />
          ) : (
            <input value={pause} onChange={(e) => setPause(e.target.value)} placeholder="1:12:30" className={`${field} w-28`} aria-label="Minutage" />
          )}
          <button type="button" onClick={savePause} disabled={busy !== null} className={secondary}>
            {busy === "pause" ? "…" : "Enregistrer la pause"}
          </button>
          {(entry.pauseSeconds !== null || entry.pausePage !== null) && (
            <button type="button" onClick={() => act("clear", { kind: "clearPause" })} disabled={busy !== null} className="text-xs text-white/50 hover:text-white">
              Effacer la pause
            </button>
          )}
        </div>
      )}

      {/* Jeu : sessions (quel que soit le statut : un jeu joué ou terminé peut en avoir d'autres) et temps total. */}
      {type === "game" && (
        <div className="space-y-2 text-sm">
          <p className="flex flex-wrap items-baseline gap-x-2 text-white/70">
            <span>
              {entry.sessionsCount > 0 ? `${entry.sessionsCount} session${entry.sessionsCount > 1 ? "s" : ""}` : "Aucune session pour l'instant."}
              {entry.playtimeMinutes ? ` · ${durationLabel(entry.playtimeMinutes)} au total` : ""}
              {entry.gameCheckpoint ? ` · Où j'en suis : ${entry.gameCheckpoint}` : ""}
            </span>
            {total === null && (
              <button
                type="button"
                onClick={() => setTotal(entry.playtimeMinutes ? `${Math.floor(entry.playtimeMinutes / 60)}:${String(entry.playtimeMinutes % 60).padStart(2, "0")}` : "")}
                className="text-xs text-white/50 underline-offset-2 hover:text-white hover:underline"
              >
                {entry.playtimeMinutes ? "Modifier le temps total" : "Indiquer le temps total"}
              </button>
            )}
          </p>
          {total !== null && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                placeholder="Temps total (2:34 ou 154)"
                className={`${field} w-48`}
                aria-label="Temps de jeu total"
                autoFocus
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={async () => {
                  const seconds = total.trim() ? parseClock(total.includes(":") ? `${total}:00` : total) : 0;
                  if (seconds === null) return;
                  if (await act("playtime", { kind: "playtime", minutes: Math.round(seconds / 60) })) setTotal(null);
                }}
                className={primary}
              >
                {busy === "playtime" ? "…" : "Enregistrer"}
              </button>
              <button type="button" onClick={() => setTotal(null)} className="text-xs text-white/50 hover:text-white">
                Annuler
              </button>
              <span className="w-full text-xs text-white/50">Sans créer de session : les prochaines sessions s&apos;ajouteront à ce total.</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {dateField}
            <input value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="Durée (1:30 ou 90)" className={`${field} w-40`} aria-label="Durée de la session" />
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Où j'en suis (facultatif)" maxLength={500} className={`${field} min-w-48 flex-1`} />
            <button
              type="button"
              disabled={busy !== null}
              onClick={async () => {
                const seconds = minutes.trim() ? parseClock(minutes.includes(":") ? `${minutes}:00` : minutes) : null;
                const ok = await act("session", { kind: "session", ...dated, minutes: seconds !== null ? Math.round(seconds / 60) : undefined, note });
                if (ok) {
                  setMinutes("");
                  setNote("");
                }
              }}
              className={primary}
            >
              {busy === "session" ? "…" : "+ J'ai fait une session"}
            </button>
          </div>
        </div>
      )}

      {/* Terminer. */}
      {!done && !isolated && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-sm">
          <button type="button" onClick={() => act("complete", { kind: "complete", ...dated })} disabled={busy !== null} className={secondary}>
            {busy === "complete" ? "…" : `✓ ${type === "movie" ? "Vu" : "Terminé"}`}
          </button>
          {type !== "tv" && type !== "anime" && !reading && dateField}
          <span className="text-xs text-white/50">
            {type === "movie" ? "Ajoute un visionnage au journal." : "Passe l'œuvre en terminée et la compte dans ton journal."}
          </span>
        </div>
      )}

      {error && <p className="mt-2 text-sm text-rose-400">{error}</p>}
    </section>
  );
}
