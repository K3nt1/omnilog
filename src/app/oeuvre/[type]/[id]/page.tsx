import { FriendsOnWork } from "@/components/friends/FriendsOnWork";
import { HideToggle } from "@/components/friends/HideToggle";
import { ListNotes } from "@/components/friends/ListNotes";
import { notesFor } from "@/lib/comments";
import { friendsOnWork } from "@/lib/friends";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import Link from "next/link";
import { TypeBackdrop } from "@/components/ambiance/Types";
import { notFound } from "next/navigation";
import { AddToLibrary } from "@/components/fiche/AddToLibrary";
import { FicheActions } from "@/components/fiche/FicheActions";
import { IssueList } from "@/components/fiche/IssueList";
import { ProgressPanel } from "@/components/fiche/ProgressPanel";
import { Journal } from "@/components/fiche/Journal";
import { PublisherField } from "@/components/fiche/PublisherField";
import { OwnershipPanel } from "@/components/fiche/OwnershipPanel";
import { PlayedOnPanel } from "@/components/fiche/PlayedOnPanel";
import { SeasonList } from "@/components/fiche/SeasonList";
import { Suggestions } from "@/components/fiche/Suggestions";
import { AnimeEpisodeList } from "@/components/fiche/AnimeEpisodeList";
import { SeasonReviewPrompt } from "@/components/fiche/SeasonReviews";
import { TrackingPanel } from "@/components/fiche/TrackingPanel";
import { getLibraryStatuses, getStoredFiche, type StoredFiche, type StoredMedia } from "@/lib/entry";
import { getFiche, type MediaFiche } from "@/lib/fiche";
import type { FicheScore, RelatedWork } from "@/lib/fiche/types";
import {
  dateLabel,
  durationLabel,
  ficheHref,
  statusLabel,
  TYPE_LABELS,
  TYPE_SINGULAR,
  TYPE_SLUGS,
  typeFromSlug,
} from "@/lib/labels";
import { ReleaseText } from "@/components/ReleaseText";
import { refreshRelease } from "@/lib/release";
import { displayRelease } from "@/lib/release-shared";
import { SourceError } from "@/lib/sources/http";
import { isFicheId, isManualId, sourceOf, yearOf, type MediaType } from "@/lib/types";
import { canEditManual, manualSeasons } from "@/lib/manual";
import { requirePageUser } from "@/lib/auth";
import { withUsage } from "@/lib/api-usage";
import type { CurrentUser } from "@/lib/user";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ type: string; id: string }> };

const SOURCE_NAME: Record<MediaType, string> = { movie: "TMDB", tv: "TMDB", anime: "MyAnimeList", manga: "MyAnimeList", game: "IGDB", comic: "Comic Vine" };

const REGION_NAMES: Record<string, string> = { CY: "Chypre", FR: "France", BE: "Belgique", CH: "Suisse", CA: "Canada" };

async function load(slug: string, id: string) {
  const user = await requirePageUser();
  const { env } = getCloudflareContext();
  return withUsage(env.DB, user.id, "fiche", () => loadFiche(user, slug, id));
}

async function loadFiche(user: CurrentUser, slug: string, id: string) {
  const userId = user.id;
  const type = typeFromSlug(slug);
  if (!type || !isFicheId(id)) return null;
  const { env } = getCloudflareContext();
  const stored = await getStoredFiche(env.DB, userId, type, id);
  // Œuvre ajoutée à la main : aucune source à interroger, la fiche vient de la base.
  if (isManualId(id)) {
    if (!stored.media) return null;
    const seasons = type === "tv" ? await manualSeasons(env.DB, stored.media.id) : [];
    const fiche = ficheFromStore(type, id, stored.media, seasons);
    const addedBy = stored.media.addedBy === null ? "un compte supprimé" : stored.media.addedBy === userId ? "toi" : (stored.media.addedByName ?? "un ami");
    return { type, stored, fiche, sourceError: null, statuses: new Map(), release: null, manual: true, addedBy, canEdit: canEditManual(user, stored.media.addedBy) };
  }
  let fiche: MediaFiche | null = null;
  let sourceError: string | null = null;
  try {
    fiche = await getFiche(env, type, id, stored.watchRegion);
  } catch (error) {
    if (error instanceof SourceError && error.status === 404 && !stored.media) return null;
    sourceError = error instanceof SourceError ? error.message : `${SOURCE_NAME[type]} : erreur inattendue`;
    console.error("Fiche en échec", type, id, error);
  }
  if (!fiche && !stored.media) return { type, stored, fiche: null, sourceError, statuses: new Map(), release: null, manual: false, addedBy: null, canEdit: false };
  const related = fiche?.related.flatMap((g) => g.works) ?? [];
  // Prochaine sortie : mise à jour en base pour une œuvre enregistrée (vignettes, bandeau), sinon celle de la source.
  const [statuses, release] = await Promise.all([
    related.length > 0 ? getLibraryStatuses(env.DB, userId, related) : Promise.resolve(new Map()),
    stored.media && fiche
      ? refreshRelease(env, type, { ...stored.media, externalId: id }, fiche)
      : Promise.resolve(fiche?.nextRelease ?? displayRelease(stored.media?.release)),
  ]);
  return { type, stored, fiche, sourceError, statuses, release, manual: false, addedBy: null, canEdit: false };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { type: slug, id } = await params;
  const type = typeFromSlug(slug);
  if (!type || !isFicheId(id)) return { title: "Introuvable" };
  const { env } = getCloudflareContext();
  // Avec la source : la requête utilise l'index unique (type, source, external_id) et ne lit qu'une ligne.
  const { results } = await env.DB.prepare("SELECT title FROM media WHERE type = ? AND source = ? AND external_id = ?")
    .bind(type, sourceOf(type, id), id)
    .all<{ title: string }>();
  return { title: results[0]?.title ?? TYPE_SINGULAR[type] };
}

/** Fiche minimale à partir de la base quand la source ne répond pas. */
function ficheFromStore(type: MediaType, externalId: string, m: StoredMedia, seasons: MediaFiche["seasons"] = []): MediaFiche {
  return {
    type,
    externalId,
    title: m.title,
    originalTitle: m.originalTitle,
    overview: m.overview,
    posterUrl: m.posterUrl,
    backdropUrl: m.backdropUrl,
    releaseDate: m.releaseDate,
    releaseLabel: "Sortie",
    runtimeMinutes: m.runtimeMinutes,
    totalEpisodes: m.totalEpisodes,
    totalChapters: m.totalChapters,
    totalVolumes: m.totalVolumes,
    state: null,
    isOngoing: m.isOngoing,
    genres: m.genres,
    credits: [],
    cast: [],
    seasons,
    platforms: m.platforms,
    timeToBeat: null,
    nextEpisode: null,
    nextRelease: null,
    providers: null,
    related: [],
    links: [],
    scores: [],
  };
}

const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });

/** Notes des sources : « TMDB 7,8/10 · 12 k votes », « MyAnimeList 8,9/10 · n° 42 ». */
function SourceScores({ scores }: { scores: FicheScore[] }) {
  if (scores.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2 text-sm" aria-label="Notes des sources">
      {scores.map((sc) => (
        <li key={sc.source} className="rounded-lg bg-white/5 px-3 py-1 ring-1 ring-white/10">
          <span className="text-white/60">{sc.source} </span>
          <span className="font-semibold">
            {sc.scale === 100 ? Math.round(sc.value) : sc.value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}
          </span>
          <span className="text-white/50">/{sc.scale}</span>
          {sc.rank ? <span className="text-white/50"> · n° {sc.rank.toLocaleString("fr-FR")}</span> : null}
          {sc.votes ? (
            <span className="text-white/50">
              {" "}
              · {compact.format(sc.votes)} {sc.votesLabel}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Jours pendant lesquels l'invitation « Saison terminée, tu la notes ? » reste proposée. */
const PROMPT_DAYS = 14;

/**
 * Saison à proposer de noter : le dernier épisode vu est le dernier de sa saison, il date de moins de
 * PROMPT_DAYS jours, et aucune note / critique de cette saison n'a été écrite depuis.
 */
function seasonToReview(
  journal: StoredFiche["journal"],
  reviews: StoredFiche["seasonReviews"],
  seasons: MediaFiche["seasons"],
): { season: number; name: string | null; logId: number } | null {
  const last = journal.find((l) => l.kind === "episode");
  if (!last || last.season === null || last.season < 1 || last.episode === null) return null;
  const info = seasons.find((s) => s.seasonNumber === last.season);
  if (!info || info.episodeCount === 0 || last.episode < info.episodeCount) return null;
  if (Date.now() - Date.parse(last.at) > PROMPT_DAYS * 86400_000) return null;
  if (reviews.some((r) => r.season === last.season && r.createdAt >= last.at)) return null;
  return { season: last.season, name: info.name, logId: last.id };
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** « 2 h 15 », « 5 saisons · 48 épisodes · 45 min », « 120 chapitres · 12 tomes »… */
function durationLine(f: MediaFiche): string | null {
  const parts: string[] = [];
  if (f.type === "movie" && f.runtimeMinutes) parts.push(durationLabel(f.runtimeMinutes));
  if (f.type === "tv") {
    const seasons = f.seasons.filter((s) => s.seasonNumber > 0).length;
    if (seasons) parts.push(plural(seasons, "saison"));
  }
  if ((f.type === "tv" || f.type === "anime") && f.totalEpisodes) parts.push(plural(f.totalEpisodes, "épisode"));
  if ((f.type === "tv" || f.type === "anime") && f.runtimeMinutes) parts.push(`${f.runtimeMinutes} min par épisode`);
  if (f.type === "manga") {
    if (f.totalChapters) parts.push(plural(f.totalChapters, "chapitre"));
    if (f.totalVolumes) parts.push(plural(f.totalVolumes, "tome"));
  }
  if (f.type === "comic" && f.totalChapters) parts.push(f.totalChapters > 1 ? `${f.totalChapters} numéros` : "1 numéro");
  if (f.type === "game" && f.timeToBeat?.normally) parts.push(`≈ ${durationLabel(f.timeToBeat.normally)} pour le finir`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Titre d'une fiche, dans la police et la couleur de l'ambiance de son type. */
const FICHE_TITLE: Record<MediaType, string> = {
  movie: "text-4xl text-accent-2 sm:text-5xl",
  tv: "text-5xl text-accent sm:text-6xl",
  anime: "titre-neon text-4xl sm:text-5xl",
  manga: "text-4xl font-extrabold sm:text-5xl",
  comic: "titre-pop text-5xl uppercase tracking-[0.03em] sm:text-6xl",
  game: "titre-arcade text-2xl uppercase leading-snug sm:text-3xl",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="type-titre mb-3 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function RelatedCard({ work, status, currentType }: { work: RelatedWork; status: string | null; currentType: MediaType }) {
  return (
    <Link href={ficheHref(work.type, work.externalId)} className="group flex flex-col" title={work.title}>
      <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-white/5 ring-1 ring-white/10 transition group-hover:ring-white/40">
        {work.posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={work.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center p-2 text-center text-xs text-white/50">{work.title}</div>
        )}
        <div className="absolute inset-x-0 top-0 flex flex-wrap gap-1 p-1.5 text-[11px]">
          {work.relation && <span className="rounded bg-black/75 px-1.5 py-0.5">{work.relation}</span>}
        </div>
        {status && (
          <div className="absolute inset-x-0 bottom-0 p-1.5 text-[11px]">
            <span className="rounded bg-emerald-600/90 px-1.5 py-0.5">✓ {status}</span>
          </div>
        )}
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-tight">{work.title}</p>
      <p className="text-xs text-white/50">{[work.year, work.type !== currentType ? TYPE_SINGULAR[work.type] : null].filter(Boolean).join(" · ")}</p>
    </Link>
  );
}

/** Fiche d'une œuvre : infos en direct depuis la source, ton suivi, ton journal, les œuvres liées. */
export default async function FichePage({ params }: Props) {
  const { type: slug, id } = await params;
  const data = await load(slug, id);
  if (!data) notFound();
  const { type, stored, sourceError, statuses, release, manual, addedBy, canEdit } = data;

  if (!data.fiche && !stored.media) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="mb-3 text-2xl font-bold">Fiche indisponible</h1>
        <p className="text-white/60">{sourceError ?? "La source n'a pas répondu."} Réessaie dans un instant.</p>
      </main>
    );
  }

  const f = data.fiche ?? ficheFromStore(type, id, stored.media!);
  const entry = stored.entry;
  const me = await requirePageUser();
  const db = getCloudflareContext().env.DB;
  const friends = stored.media ? await friendsOnWork(db, me.id, stored.media.id) : [];
  // Petits mots : ceux laissés sur ton œuvre, et ceux sur l'œuvre de chaque ami.
  const [myNotes, ...friendNotes] = await Promise.all([
    entry ? notesFor(db, me.id, entry.id, true) : Promise.resolve([]),
    ...friends.map((fr) => notesFor(db, me.id, fr.entryId, false)),
  ]);
  const notesByEntry = Object.fromEntries(friends.map((fr, i) => [fr.entryId, friendNotes[i]]));
  const poster = entry?.customPosterUrl ?? stored.media?.posterUrl ?? f.posterUrl;
  const backdrop = entry?.customBackdropUrl ?? f.backdropUrl ?? stored.media?.backdropUrl;
  const year = yearOf(f.releaseDate);
  // Année seule connue (œuvre ajoutée à la main, jeu à date vague) : jamais affichée comme un 1er janvier.
  const releaseText = f.releaseDate && stored.media?.releasePrecision === "year" ? f.releaseDate.slice(0, 4) : f.releaseDate ? dateLabel(f.releaseDate) : null;
  const duration = durationLine(f);
  const toReview = type === "tv" && entry ? seasonToReview(stored.journal, stored.seasonReviews, f.seasons) : null;
  const seasonNames = Object.fromEntries(f.seasons.map((s) => [s.seasonNumber, s.name]));
  // Lien Letterboxd importé : plus précis que le lien construit à partir de l'identifiant TMDB.
  const links = f.links.map((l) =>
    l.label === "Letterboxd" && stored.media?.externalLinks.letterboxd ? { ...l, url: stored.media.externalLinks.letterboxd } : l,
  );
  const mangadex = stored.media?.externalLinks.mangadex;
  if (mangadex?.startsWith("https://")) links.push({ label: "MangaDex", url: mangadex });
  const providers = f.providers;
  const hasOffers = providers && (providers.stream.length || providers.free.length || providers.rent.length || providers.buy.length);

  return (
    <TypeBackdrop type={type} className="pb-16">
      {/* En-tête : image de fond, affiche, titre */}
      <div className="relative">
        {backdrop && (
          <div className="absolute inset-0 -z-10 h-80 overflow-hidden sm:h-96">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={backdrop}
              alt=""
              className="h-full w-full object-cover opacity-30"
              style={entry?.backdropPosition ? { objectPosition: entry.backdropPosition } : undefined}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-neutral-950/30 via-neutral-950/70 to-neutral-950" />
          </div>
        )}
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-8 sm:flex-row sm:pt-16">
          <div className="w-36 shrink-0 self-center overflow-hidden rounded-xl bg-white/5 shadow-2xl ring-1 ring-white/15 sm:w-56 sm:self-start">
            {poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt={`Affiche de ${f.title}`} className="aspect-[2/3] w-full object-cover" />
            ) : (
              <div className="flex aspect-[2/3] items-center justify-center p-4 text-center text-white/50">{f.title}</div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <p className="text-sm text-white/60">
                <Link href={`/${TYPE_SLUGS[type]}`} className="hover:text-white">
                  {TYPE_LABELS[type]}
                </Link>
                {entry?.isFocus && (entry.drawnAt ? " · 🎲 Tiré au sort" : " · 🎯 En ce moment")}
                {manual && ` · ✎ Ajoutée à la main par ${addedBy}`}
              </p>
              <h1 className={`font-hero break-words leading-[1.05] ${FICHE_TITLE[type]}`}>{f.title}</h1>
              {f.originalTitle && <p className="mt-1 text-lg text-white/60">{f.originalTitle}</p>}
              <p className="mt-2 text-sm text-white/70">
                {[year, duration, f.state].filter(Boolean).join(" · ")}
              </p>
            </div>

            {f.genres.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {f.genres.map((g) => (
                  <li key={g} className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-white/80">
                    {g}
                  </li>
                ))}
              </ul>
            )}

            <SourceScores scores={f.scores} />

            {entry ? (
              <>
                <TrackingPanel key={`${entry.status}|${entry.rating}|${entry.isFavorite}|${entry.startedAt}|${entry.completedAt}`} entry={entry} type={type} />
                <ProgressPanel
                  key={`${entry.status}|${entry.currentSeason}|${entry.currentEpisode}|${entry.currentChapter}|${entry.currentVolume}|${entry.pauseSeconds}|${entry.pausePage}|${entry.sessionsCount}`}
                  entry={entry}
                  type={type}
                  seasons={f.seasons}
                  totalEpisodes={f.totalEpisodes}
                  totalChapters={f.totalChapters}
                  totalVolumes={f.totalVolumes}
                />
                {toReview && (
                  <SeasonReviewPrompt entryId={entry.id} season={toReview.season} seasonName={toReview.name} logId={toReview.logId} />
                )}
                <HideToggle key={String(entry.hiddenFromFriends)} entryId={entry.id} hidden={entry.hiddenFromFriends} />
              </>
            ) : (
              <AddToLibrary type={type} externalId={id} />
            )}

            {links.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {links.map((l) => (
                  <a
                    key={l.label}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
                  >
                    {l.label} ↗
                  </a>
                ))}
              </div>
            )}

            {stored.media && (
              <FicheActions
                type={type}
                slug={slug}
                externalId={id}
                title={f.title}
                entry={
                  entry
                    ? {
                        id: entry.id,
                        customPosterUrl: entry.customPosterUrl,
                        customBackdropUrl: entry.customBackdropUrl,
                        backdropPosition: entry.backdropPosition,
                      }
                    : null
                }
                journalCount={stored.journal.length + stored.seasonReviews.length}
                sourcePoster={f.posterUrl ?? stored.media.posterUrl}
                sourceBackdrop={f.backdropUrl ?? stored.media.backdropUrl}
                canEditManual={canEdit}
                manual={
                  manual
                    ? {
                        title: f.title,
                        release: f.releaseDate ? (stored.media.releasePrecision === "year" ? f.releaseDate.slice(0, 4) : f.releaseDate) : "",
                        posterUrl: stored.media.posterUrl ?? "",
                        overview: f.overview ?? "",
                        runtimeMinutes: f.runtimeMinutes,
                        totalEpisodes: f.totalEpisodes,
                        seasons: f.seasons.map((s) => s.episodeCount),
                        totalChapters: f.totalChapters,
                        totalVolumes: f.totalVolumes,
                        platforms: f.platforms,
                      }
                    : null
                }
              />
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto mt-10 max-w-6xl space-y-10 px-4">
        {sourceError && (
          <p className="rounded-lg bg-amber-500/10 px-4 py-2 text-sm text-amber-300">
            Infos complètes indisponibles pour l&apos;instant ({sourceError}) : seules les données enregistrées sont affichées.
          </p>
        )}

        {f.overview && (
          <Section title="Synopsis">
            <p className="max-w-3xl whitespace-pre-line leading-relaxed text-white/85">{f.overview}</p>
          </Section>
        )}

        {(release || f.nextEpisode) && (
          <p className="rounded-lg bg-violet-500/10 px-4 py-3 text-sm text-violet-200">
            <span className="font-medium">
              {type === "manga"
                ? "Dernier chapitre : "
                : type === "comic"
                  ? release?.kind === "next"
                    ? "Prochain numéro : "
                    : "Dernier numéro : "
                  : "Prochain épisode : "}
            </span>
            {release ? (
              <ReleaseText release={release} />
            ) : (
              f.nextEpisode && (
                <>
                  {f.nextEpisode.label}
                  {f.nextEpisode.date && ` — le ${dateLabel(f.nextEpisode.date)}`}
                </>
              )
            )}
            {/* Anime : le rythme de diffusion en plus du prochain épisode daté. */}
            {release && type === "anime" && f.nextEpisode && <span className="text-violet-300/70"> · {f.nextEpisode.label}</span>}
            {/* Comic : le dernier paru, quand le suivant est déjà annoncé. */}
            {release?.kind === "next" && release.lastLabel && <span className="text-violet-300/70"> · dernier paru : {release.lastLabel}</span>}
          </p>
        )}

        {providers && (
          <Section title={`Où regarder${REGION_NAMES[providers.region] ? ` (${REGION_NAMES[providers.region]})` : ` (${providers.region})`}`}>
            {hasOffers ? (
              <div className="space-y-3">
                {(
                  [
                    ["Abonnement", providers.stream],
                    ["Gratuit", providers.free],
                    ["Location", providers.rent],
                    ["Achat", providers.buy],
                  ] as const
                ).map(([label, list]) =>
                  list.length > 0 ? (
                    <div key={label} className="flex flex-wrap items-center gap-3">
                      <span className="w-24 text-sm text-white/60">{label}</span>
                      {list.map((p) => (
                        <span key={p.name} className="flex items-center gap-2 rounded-lg bg-white/5 py-1 pl-1 pr-3 text-sm ring-1 ring-white/10">
                          {p.logoUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.logoUrl} alt="" className="h-7 w-7 rounded" loading="lazy" />
                          )}
                          {p.name}
                        </span>
                      ))}
                    </div>
                  ) : null,
                )}
              </div>
            ) : (
              <p className="text-sm text-white/60">Aucune offre légale connue dans ce pays pour l&apos;instant.</p>
            )}
            <p className="mt-3 text-xs text-white/40">
              Données{" "}
              <a href="https://www.justwatch.com" target="_blank" rel="noopener noreferrer" className="underline">
                JustWatch
              </a>
              {providers.link && (
                <>
                  {" · "}
                  <a href={providers.link} target="_blank" rel="noopener noreferrer" className="underline">
                    voir toutes les offres
                  </a>
                </>
              )}
            </p>
          </Section>
        )}

        {(f.credits.length > 0 || type === "manga" || f.platforms.length > 0 || f.releaseDate) && (
          <Section title="Infos">
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              {f.releaseDate && (
                <div>
                  <dt className="text-white/50">{f.releaseLabel}</dt>
                  <dd>{releaseText}</dd>
                </div>
              )}
              {f.credits.map((c) => (
                <div key={c.role}>
                  <dt className="text-white/50">{c.role}</dt>
                  <dd>{c.names.join(", ")}</dd>
                </div>
              ))}
              {type === "manga" && stored.media && (
                <div>
                  <dt className="text-white/50">Éditeur français</dt>
                  <dd>
                    <PublisherField mediaId={stored.media.id} initial={stored.media.publisherFr} />
                  </dd>
                </div>
              )}
              {type === "manga" && !stored.media && (
                <div>
                  <dt className="text-white/50">Éditeur français</dt>
                  <dd className="text-white/40">Ajoute le manga à ta bibliothèque pour le renseigner</dd>
                </div>
              )}
              {f.platforms.length > 0 && (
                <div className="sm:col-span-2">
                  <dt className="text-white/50">Plateformes</dt>
                  <dd>{f.platforms.join(", ")}</dd>
                </div>
              )}
              {f.timeToBeat && (
                <div className="sm:col-span-2">
                  <dt className="text-white/50">Durée de vie (IGDB)</dt>
                  <dd>
                    {[
                      f.timeToBeat.hastily && `Rapide : ${durationLabel(f.timeToBeat.hastily)}`,
                      f.timeToBeat.normally && `Normal : ${durationLabel(f.timeToBeat.normally)}`,
                      f.timeToBeat.completely && `100 % : ${durationLabel(f.timeToBeat.completely)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
              )}
            </dl>
          </Section>
        )}

        {f.cast.length > 0 && (
          <Section title={type === "tv" ? "Distribution principale" : "Distribution"}>
            <ul className="scroll-row -mx-4 -mt-1 flex gap-3 overflow-x-auto px-4 pt-1 pb-3">
              {f.cast.map((p) => (
                <li key={`${p.name}-${p.detail}`} className="w-28 shrink-0 text-sm">
                  <div className="aspect-[2/3] overflow-hidden rounded-lg bg-white/5">
                    {p.photoUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.photoUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <p className="mt-1.5 line-clamp-2 font-medium leading-tight">{p.name}</p>
                  {p.detail && <p className="line-clamp-2 text-xs text-white/50">{p.detail}</p>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {type === "game" && entry && (
          <Section title="Je l'ai sur">
            {/* Abréviations enregistrées (« PS5 », « PC ») : les mêmes noms que les filtres « Sorti sur » et « Possédé sur ». */}
            <OwnershipPanel entryId={entry.id} releasePlatforms={stored.media?.platforms.length ? stored.media.platforms : f.platforms} initial={stored.ownership} />
          </Section>
        )}
        {type === "game" && entry && (
          <Section title="Joué sur">
            <PlayedOnPanel
              entryId={entry.id}
              suggestions={[...new Set([...(stored.media?.platforms.length ? stored.media.platforms : f.platforms), ...stored.ownership.filter((o) => o.format !== "emulated").map((o) => o.platform)])]}
              initial={entry.playedOn}
            />
          </Section>
        )}

        {f.seasons.length > 0 && !manual && (
          <Section title="Saisons et épisodes">
            <SeasonList tmdbId={id} seasons={f.seasons} entryId={entry?.id ?? null} reviews={stored.seasonReviews} />
          </Section>
        )}

        {type === "anime" && !manual && (
          <Section title="Épisodes">
            <AnimeEpisodeList
              malId={id}
              start={f.releaseDate}
              total={f.totalEpisodes}
              entryId={entry?.id ?? null}
              currentEpisode={entry && entry.status !== "completed" && entry.status !== "planned" ? (entry.currentEpisode ?? 1) : null}
            />
          </Section>
        )}

        {type === "comic" && !manual && (
          <Section title="Numéros">
            <IssueList
              comicId={id}
              issueCount={f.totalChapters}
              entryId={entry?.id ?? null}
              currentIssue={entry && entry.followsSeries && entry.status !== "completed" ? (entry.currentChapter ?? 1) : null}
            />
          </Section>
        )}

        {entry && myNotes.length > 0 && (
          <section id="petits-mots" className="scroll-mt-24">
            <h2 className="type-titre mb-3 text-xl font-semibold">Petits mots de mes amis</h2>
            <ListNotes entryId={entry.id} notes={myNotes} canWrite={false} />
          </section>
        )}

        <FriendsOnWork friends={friends} type={type} notes={notesByEntry} />

        <Journal
          lines={stored.journal}
          type={type}
          entryId={entry?.id ?? null}
          titles={[f.title, f.originalTitle]}
          knownTags={stored.knownTags}
          seasonReviews={stored.seasonReviews}
          seasonNames={seasonNames}
        />

        {f.related.map((group) => (
          <Section key={group.title} title={group.title}>
            <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {group.works.map((w) => {
                const status = statuses.get(`${w.type}:${w.externalId}`);
                return (
                  <li key={`${w.type}-${w.externalId}`}>
                    <RelatedCard work={w} status={status ? statusLabel(status, w.type) : null} currentType={type} />
                  </li>
                );
              })}
            </ul>
          </Section>
        ))}

        {!manual && <Suggestions type={type} externalId={id} />}

        <footer className="border-t border-white/10 pt-4 text-xs text-white/40">
          Données : {SOURCE_NAME[type]}
          {type === "anime" && release && ", horaires AniList"}
          {type === "manga" && release && ", chapitres MangaDex"}
          {type === "movie" || type === "tv" ? (
            ". Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB."
          ) : type === "comic" ? (
            <>
              {" "}(
              <a href="https://comicvine.gamespot.com" target="_blank" rel="noopener noreferrer" className="underline">
                comicvine.gamespot.com
              </a>
              ).
            </>
          ) : (
            "."
          )}
        </footer>
      </div>
    </TypeBackdrop>
  );
}
