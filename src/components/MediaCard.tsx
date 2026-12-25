import Link from "next/link";
import type { LibraryCard } from "@/lib/browse-shared";
import { CardActions } from "./CardActions";
import { ReleaseText } from "./ReleaseText";
import { clockLabel, ficheHref, issueLabel, starsLabel, statusLabel, TYPE_SINGULAR } from "@/lib/labels";
import { yearOf } from "@/lib/types";

/** Progression affichée sur l'affiche, seulement pour une œuvre commencée et pas terminée. */
/** Au-delà, la barre d'un comic est continue (une case par numéro serait illisible). */
const MAX_SEGMENTS = 120;

export interface Progress {
  label: string;
  ratio: number | null;
  /** Comics : une case par numéro, allumée s'il est lu (les trous restent visibles). */
  segments?: boolean[];
}

export function progressOf(card: LibraryCard): Progress | null {
  // Comic en numéros isolés : juste combien, sans total ni barre (la série n'est pas suivie), même lue.
  if (card.type === "comic" && !card.followsSeries) {
    const n = card.readIssues?.length ?? 0;
    return n > 0 ? { label: `${n} numéro${n > 1 ? "s" : ""} lu${n > 1 ? "s" : ""}`, ratio: null } : null;
  }
  if (card.status !== "in_progress" && card.status !== "on_hold" && card.status !== "dropped") return null;
  if (card.type === "tv" && card.currentEpisode !== null) {
    const s = String(card.currentSeason ?? 1).padStart(2, "0");
    const e = String(card.currentEpisode).padStart(2, "0");
    return { label: `S${s}E${e}`, ratio: null };
  }
  if (card.type === "anime" && card.currentEpisode !== null) {
    const total = card.totalEpisodes;
    return {
      label: total ? `Ép. ${card.currentEpisode} / ${total}` : `Ép. ${card.currentEpisode}`,
      ratio: total ? Math.min(1, (card.currentEpisode - 1) / total) : null,
    };
  }
  if (card.type === "manga" && card.currentChapter !== null) {
    const chapter = card.currentChapter.toLocaleString("fr-FR");
    const total = card.totalChapters;
    const volume = card.currentVolume ? `T. ${card.currentVolume} · ` : "";
    return {
      label: total ? `${volume}Ch. ${chapter} / ${total}` : `${volume}Ch. ${chapter}`,
      ratio: total ? Math.min(1, (card.currentChapter - 1) / total) : null,
    };
  }
  if (card.type === "comic") {
    // Numéros lus plutôt que position : on lit souvent des numéros isolés (achat au détail, numéro repris dans un recueil).
    const read = card.readIssues ?? [];
    const total = card.totalChapters;
    if (read.length === 0) {
      if (card.currentChapter === null) return null;
      return { label: total ? `${issueLabel(card.currentChapter)} / ${total}` : issueLabel(card.currentChapter), ratio: null };
    }
    const label = `${read.length} lu${read.length > 1 ? "s" : ""}${total ? ` / ${total}` : ""}`;
    if (!total) return { label, ratio: null };
    const inRange = new Set(read.filter((n) => Number.isInteger(n) && n >= 1 && n <= total));
    return {
      label,
      ratio: Math.min(1, inRange.size / total),
      segments: total <= MAX_SEGMENTS ? Array.from({ length: total }, (_, i) => inRange.has(i + 1)) : undefined,
    };
  }
  return null;
}

/** Barre de progression : continue, ou une case par numéro pour un comic (trous visibles). */
export function ProgressBar({ progress, className = "" }: { progress: Progress; className?: string }) {
  if (progress.segments) {
    return (
      <span className={`flex h-1 gap-px overflow-hidden rounded ${className}`} title={progress.label}>
        {progress.segments.map((read, i) => (
          <span key={i} className={`h-full flex-1 ${read ? "bg-emerald-400" : "bg-white/20"}`} />
        ))}
      </span>
    );
  }
  return (
    <span className={`block h-1 overflow-hidden rounded bg-white/20 ${className}`}>
      <span className="block h-full bg-emerald-400" style={{ width: `${Math.round((progress.ratio ?? 0) * 100)}%` }} />
    </span>
  );
}

export function pauseOf(card: LibraryCard): string | null {
  if (card.pauseSeconds !== null) return `⏸ ${clockLabel(card.pauseSeconds)}`;
  if (card.pausePage !== null) return `⏸ p. ${card.pausePage}`;
  return null;
}

export const STATUS_STYLE: Record<LibraryCard["status"], string> = {
  planned: "bg-sky-500/80",
  in_progress: "bg-emerald-500/80",
  on_hold: "bg-amber-500/80",
  completed: "bg-neutral-700/90",
  dropped: "bg-rose-600/80",
  played: "bg-teal-600/80",
  wishlist: "bg-fuchsia-500/80",
};

/**
 * Vignette d'une œuvre : affiche (perso sinon officielle), badges, progression, pause.
 * `showType` affiche la pastille du type (utile quand la grille mélange films, séries…).
 */
export function MediaCard({
  card,
  showType = false,
  detail = null,
  actions = true,
  compact = false,
}: {
  card: LibraryCard;
  showType?: boolean;
  /** Petites affiches : seulement l'essentiel (pastilles en icônes, pas de titre original). */
  compact?: boolean;
  /** Bouton « ⋯ » d'actions rapides (♥, +1, focus, statut, note). */
  actions?: boolean;
  /** Ligne d'info sous le titre (date d'ajout, nombre de visionnages… selon le tri). */
  detail?: string | null;
}) {
  const year = yearOf(card.releaseDate);
  const stars = starsLabel(card.rating);
  const progress = progressOf(card);
  const pause = pauseOf(card);

  const href = ficheHref(card.type, card.externalId);
  return (
    <div className="group flex flex-col">
      <div className="relative">
        <Link
          href={href}
          title={card.title}
          className="relative block aspect-[2/3] overflow-hidden rounded-lg bg-white/5 ring-1 ring-white/10 transition group-hover:ring-white/40"
        >
          {card.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center p-3 text-center text-sm text-white/50">{card.title}</div>
          )}

          {compact ? (
            <>
              <div className="absolute left-1 top-1 flex gap-0.5 text-[10px]">
                {card.isFocus && <span className="rounded bg-black/70 px-1" title="En ce moment">🎯</span>}
                {card.isFavorite && <span className="rounded bg-black/70 px-1 text-rose-400" title="Favori">♥</span>}
                {card.mastered && <span className="rounded bg-black/70 px-1" title="Masterisé (fini à 100 %)">🏆</span>}
                {card.wishlisted && card.status !== "wishlist" && (
                  <span className="rounded bg-fuchsia-500/80 px-1" title="Aussi dans tes envies">
                    ♡
                  </span>
                )}
              </div>
              <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/90 to-transparent p-1 pt-4 text-[10px]">
                <span className={`h-2 w-2 shrink-0 rounded-full ring-1 ring-white/50 ${STATUS_STYLE[card.status]}`} title={statusLabel(card.status, card.type, false, !card.followsSeries)} />
                {stars && <span className="text-amber-300">★ {stars}</span>}
                {progress?.ratio != null && <ProgressBar progress={progress} className="flex-1" />}
              </div>
            </>
          ) : (
          <>
          {/* Haut : type, focus, favori */}
          <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-1 p-1.5 text-[11px] sm:text-xs">
            <div className="flex flex-wrap gap-1">
              {showType && <span className="rounded bg-black/70 px-1.5 py-0.5">{TYPE_SINGULAR[card.type]}</span>}
              {card.isFocus && <span className="rounded bg-black/70 px-1.5 py-0.5" title="En ce moment">🎯</span>}
              {card.isFavorite && (
                <span className="rounded bg-black/70 px-1.5 py-0.5 text-rose-400" title="Favori">
                  ♥
                </span>
              )}
              {card.mastered && (
                <span className="rounded bg-black/70 px-1.5 py-0.5" title="Masterisé (fini à 100 %)">
                  🏆
                </span>
              )}
              {card.release ? (
                <ReleaseText release={card.release} short className="rounded bg-violet-600/85 px-1.5 py-0.5" />
              ) : (
                card.isOngoing && <span className="rounded bg-violet-600/80 px-1.5 py-0.5">En diffusion</span>
              )}
            </div>
          </div>

          {/* Bas : statut, note, progression, pause */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-1.5 pt-6 text-[11px] sm:text-xs">
            <div className="flex flex-wrap items-center gap-1">
              <span className={`rounded px-1.5 py-0.5 ${STATUS_STYLE[card.status]}`}>{statusLabel(card.status, card.type, false, !card.followsSeries)}</span>
              {stars && <span className="rounded bg-black/70 px-1.5 py-0.5 text-amber-300">★ {stars}</span>}
              {pause && <span className="rounded bg-black/70 px-1.5 py-0.5">{pause}</span>}
            </div>
            {progress && (
              <div className="mt-1">
                <span className="font-medium">{progress.label}</span>
                {progress.ratio !== null && <ProgressBar progress={progress} className="mt-0.5" />}
              </div>
            )}
          </div>
          </>
          )}
        </Link>
        {actions && <CardActions card={card} />}
      </div>
      <Link
        href={href}
        className={`mt-1.5 line-clamp-2 font-medium leading-tight hover:underline ${compact ? "text-xs" : "text-sm"}`}
      >
        {card.title}
      </Link>
      <p className="line-clamp-1 text-xs text-white/50">
        {compact ? year : [year, card.originalTitle].filter(Boolean).join(" · ")}
      </p>
      {detail && <p className="mt-0.5 line-clamp-1 text-xs font-medium text-sky-300">{detail}</p>}
    </div>
  );
}
