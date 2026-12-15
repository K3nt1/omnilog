import Link from "next/link";
import { SpoilerGate } from "../rich/SpoilerGate";
import type { ActivityNumber, FeedItem } from "@/lib/activity";
import type { LibraryCard } from "@/lib/browse-shared";
import { dateLabel, durationLabel, episodeName, ficheHref, issueLabel, starsLabel, statusLabel, TYPE_SINGULAR } from "@/lib/labels";
import type { MediaType } from "@/lib/types";
import { htmlToPlain } from "../RichText";
import { Handwritten } from "../ambiance/Chaleur";

type Log = Exclude<FeedItem, { kind: "add" }>;
type Add = Extract<FeedItem, { kind: "add" }>;

const VERB: Record<MediaType, string> = { movie: "Vu", tv: "Vu", anime: "Vu", manga: "Lu", game: "Joué", comic: "Lu" };
const pad = (n: number) => String(n).padStart(2, "0");

const excerpt = (html: string, max = 180) => {
  const text = htmlToPlain(html).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text;
};

/** « S02E03 », « Ép. 12 », « Ch. 1 110 », « #42 », « Tome 3 ». */
function numberLabel(n: ActivityNumber, logKind: string | null, type: MediaType): string | null {
  if (logKind === "episode" && n.episode !== null) return n.season !== null ? `S${pad(n.season)}E${pad(n.episode)}` : `Ép. ${n.episode}`;
  if (logKind === "chapter" && n.chapter !== null) return type === "comic" ? issueLabel(n.chapter) : `Ch. ${n.chapter.toLocaleString("fr-FR")}`;
  if (logKind === "volume" && n.volume !== null) return `Tome ${n.volume}`;
  return null;
}

const UNIT: Record<string, [string, string]> = { episode: ["épisode", "épisodes"], chapter: ["chapitre", "chapitres"], volume: ["tome", "tomes"] };

/** Ce qui a été vu / lu / joué : « S02E02 · The Hounds of Baskerville », « Ch. 10 → Ch. 14 · 5 chapitres », « Session de 1 h 30 ». */
export function activityWhat(item: Log): string | null {
  const type = item.card.type;
  if (item.kind === "season") return item.season !== null ? `Saison ${item.season}` : null;
  if (item.numbers.length > 1) {
    const first = numberLabel(item.numbers[0], item.logKind, type);
    const last = numberLabel(item.numbers[item.numbers.length - 1], item.logKind, type);
    const unit = type === "comic" && item.logKind === "chapter" ? ["numéro", "numéros"] : (UNIT[item.logKind ?? ""] ?? ["", ""]);
    return [first && last ? `${first} → ${last}` : null, `${item.numbers.length} ${unit[1]}`].filter(Boolean).join(" · ");
  }
  const name = item.note && item.logKind !== "session" ? episodeName(item.note, [item.card.title, item.card.originalTitle]) : null;
  if (item.logKind === "session") return item.minutes ? `Session de ${durationLabel(item.minutes)}` : "Session";
  const parts = [numberLabel(item.numbers[0], item.logKind, type), item.logKind === "episode" ? name : null].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Quand : « Vu le 11 janv. 2026 », « Critique le 3 mars 2026 ». */
export function activityWhen(item: Log): string {
  const type = item.card.type;
  const when = dateLabel(item.at);
  if (item.kind === "season") return `Critique le ${when}`;
  if (item.kind === "done") return `${statusLabel("completed", type)} le ${when}`;
  if (item.logKind === "session") return `Le ${when}`;
  if (item.undated) return `${item.logKind === "complete" ? "Terminé" : VERB[type]} · ajouté le ${when}`;
  if (item.logKind === "complete") return `Terminé le ${when}`;
  return `${VERB[type]} le ${when}`;
}

function Who({ item }: { item: FeedItem }) {
  if (!item.who) return null;
  return <Handwritten username={item.who.username} className="activite-pseudo text-2xl" />;
}

function Thumb({ card, className }: { card: LibraryCard; className: string }) {
  return (
    <Link href={ficheHref(card.type, card.externalId)} title={card.title} className={`block shrink-0 overflow-hidden rounded bg-white/5 ${className}`}>
      {card.posterUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      )}
    </Link>
  );
}

/** Une ligne d'activité : vu / lu / joué, terminé, noté, critiqué (avec le pseudo de l'ami s'il ne s'agit pas de toi). */
function LogCard({ item, showType, tilt }: { item: Log; showType: boolean; tilt?: string }) {
  const what = activityWhat(item);
  const href = ficheHref(item.card.type, item.card.externalId);
  return (
    <article
      className="polaroid h-full rounded bg-neutral-900 p-3 shadow-[0_8px_20px_rgb(0_0_0/0.12)]"
      style={tilt ? ({ "--tilt": tilt } as React.CSSProperties) : undefined}
    >
      <div className="flex gap-3">
        <Thumb card={item.card} className="h-28 w-[4.75rem]" />
        <div className="min-w-0 py-0.5 text-sm">
          <Who item={item} />
          <p className="mt-0.5 line-clamp-2 font-extrabold leading-tight">
            <Link href={href} className="hover:underline">
              {item.card.title}
            </Link>
            {showType && <span className="ml-1 text-xs font-normal text-white/40">{TYPE_SINGULAR[item.card.type]}</span>}
          </p>
          {what && <p className="mt-1 line-clamp-2 text-[13px]">{what}</p>}
          <p className="mt-1 text-xs text-white/60">{activityWhen(item)}</p>
          {item.logKind === "session" && item.note && (
            <p className="line-clamp-2 text-xs text-white/60">
              Où {item.who ? "il en est" : "j'en suis"} : {item.note}
            </p>
          )}
          {item.rating !== null && <p className="mt-0.5 text-[13px] text-amber-300">★ {starsLabel(item.rating)}</p>}
        </div>
      </div>
      {item.review && (
        <div className="mt-2">
          <SpoilerGate hidden={item.spoiler} compact>
            <p className="line-clamp-3 font-hand text-xl leading-tight">« {excerpt(item.review)} »</p>
          </SpoilerGate>
        </div>
      )}
    </article>
  );
}

/** Ajouts du même jour, en une ligne compacte : « Léa a ajouté 3 œuvres » et leurs affiches. */
function AddCard({ item }: { item: Add }) {
  const n = item.cards.length;
  const shown = item.cards.slice(0, 5);
  const single = n === 1 ? item.cards[0] : null;
  return (
    <div className="flex h-full flex-col gap-2 rounded-[14px] border-2 border-dashed border-white/20 p-3">
      <p className="text-sm text-white/70">
        {item.who ? <Who item={item} /> : <span className="font-semibold text-white/80">Moi</span>}{" "}
        {single ? (
          <>
            · ajouté <span className="text-white/80">({statusLabel(single.status, single.type).toLowerCase()})</span>
          </>
        ) : (
          <>· {n} ajouts</>
        )}{" "}
        · {dateLabel(item.at)}
      </p>
      <div className="flex items-center gap-1.5">
        {shown.map((card) => (
          <Thumb key={card.entryId} card={card} className="h-14 w-10" />
        ))}
        {n > shown.length && <span className="px-1 text-xs text-white/50">+{n - shown.length}</span>}
      </div>
      <p className="line-clamp-2 text-xs text-white/70">{item.cards.map((c) => c.title).join(", ")}</p>
    </div>
  );
}

/** `tilt` : inclinaison du polaroïd (fil d'activité de la page Amis). */
export function ActivityCard({ item, showType = false, tilt }: { item: FeedItem; showType?: boolean; tilt?: string }) {
  return item.kind === "add" ? <AddCard item={item} /> : <LogCard item={item} showType={showType} tilt={tilt} />;
}
