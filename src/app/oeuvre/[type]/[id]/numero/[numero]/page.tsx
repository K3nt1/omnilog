// Page d'un numéro de comic : /oeuvre/comics/796/numero/742 (numéro tel qu'affiché par Comic Vine : « 742 », « Annual 1 »).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IssueActions } from "@/components/fiche/IssueList";
import { UnitView, type UnitNav } from "@/components/fiche/UnitView";
import { withUsage } from "@/lib/api-usage";
import { requirePageUser } from "@/lib/auth";
import { getIssueLogs, getStoredFiche } from "@/lib/entry";
import { matchIssues } from "@/lib/fiche/issues";
import { dateLabel, ficheHref, issueHref } from "@/lib/labels";
import { findComicVineIssue, getComicVineIssue, getComicVineIssuePage, issueNumber, stripHtml, type CvIssue } from "@/lib/sources/comicvine";
import { SourceError } from "@/lib/sources/http";
import { friendsOnUnit, myUnitLogs } from "@/lib/unit-page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ type: string; id: string; numero: string }> };

/** Même saisie que « Aller au numéro » : pas de virgule ni de deux-points (syntaxe des filtres Comic Vine). */
const NUMBER_INPUT = /^[\p{L}\p{N} ._½-]{1,20}$/u;

function parse(p: Awaited<Props["params"]>): { id: string; label: string } | null {
  let label: string;
  try {
    label = decodeURIComponent(p.numero).trim();
  } catch {
    return null;
  }
  if (p.type !== "comics" || !/^\d{1,12}$/.test(p.id) || !NUMBER_INPUT.test(label)) return null;
  return { id: p.id, label };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = parse(await params);
  if (!p) return { title: "Introuvable" };
  const { env } = getCloudflareContext();
  const row = await env.DB.prepare("SELECT title FROM media WHERE type = 'comic' AND source = 'comicvine' AND external_id = ?").bind(p.id).first<{ title: string }>();
  return { title: `${row?.title ?? "Comic"} · #${p.label}` };
}

/** Numéros voisins dans l'ordre de la liste de la fiche (la page de 100 qui contient ce numéro, et sa voisine au bord). */
async function neighbours(env: CloudflareEnv, id: string, issue: CvIssue): Promise<{ prev: CvIssue | null; next: CvIssue | null }> {
  const n = issueNumber(issue.issue_number);
  if (n === null) return { prev: null, next: null };
  const page = await getComicVineIssuePage(env, id, { around: n });
  const at = page.issues.findIndex((i) => i.id === issue.id);
  if (at < 0) return { prev: null, next: null };
  let prev: CvIssue | null = page.issues[at - 1] ?? null;
  let next: CvIssue | null = page.issues[at + 1] ?? null;
  if (!prev && page.page > 0) prev = (await getComicVineIssuePage(env, id, page.page - 1).catch(() => null))?.issues.at(-1) ?? null;
  if (!next && page.page < page.pages - 1) next = (await getComicVineIssuePage(env, id, page.page + 1).catch(() => null))?.issues[0] ?? null;
  return { prev, next };
}

export default async function IssuePage({ params }: Props) {
  const p = parse(await params);
  if (!p) notFound();
  const user = await requirePageUser();
  const { env } = getCloudflareContext();
  const data = await withUsage(env.DB, user.id, "numeros", async () => {
    const stored = await getStoredFiche(env.DB, user.id, "comic", p.id);
    let found: CvIssue[];
    try {
      found = await findComicVineIssue(env, p.id, p.label);
    } catch (error) {
      if (error instanceof SourceError && error.status === 404) return null;
      throw error;
    }
    // Le numéro exact d'abord (« 7 » plutôt que « 7.0 »).
    const issue = found.find((i) => i.issue_number.trim().toLowerCase() === p.label.toLowerCase()) ?? found[0];
    if (!issue) return null;
    const number = issueNumber(issue.issue_number);
    const [detail, around, issueLogs, logs, friends] = await Promise.all([
      getComicVineIssue(env, issue.id).catch(() => null),
      neighbours(env, p.id, issue).catch(() => ({ prev: null, next: null })),
      getIssueLogs(env.DB, user.id, p.id),
      number !== null ? myUnitLogs(env.DB, user.id, "comic", p.id, { kind: "chapter", chapter: number }) : Promise.resolve([]),
      number !== null ? friendsOnUnit(env.DB, user.id, "comic", p.id, { kind: "chapter", chapter: number }) : Promise.resolve([]),
    ]);
    const [matched] = matchIssues([issue], issueLogs);
    const nav = (i: CvIssue | null): UnitNav | null => (i ? { href: issueHref(p.id, i.issue_number), code: `#${i.issue_number}`, title: i.name?.trim() || null } : null);
    return { stored, issue: matched, number, detail, logs, friends, prev: nav(around.prev), next: nav(around.next) };
  });
  if (!data) notFound();
  const { stored, issue, number, detail, logs, friends, prev, next } = data;
  const entryId = stored.entry?.id ?? null;
  const title = stored.media?.title ?? detail?.volume?.name ?? "Comic";

  // Auteurs par rôle (« writer » → Scénario…), puis les personnages principaux.
  const ROLES: Record<string, string> = { writer: "Scénario", artist: "Dessin", penciler: "Dessin", penciller: "Dessin", inker: "Encrage", colorist: "Couleurs", cover: "Couverture" };
  const byRole = new Map<string, string[]>();
  for (const c of detail?.person_credits ?? []) {
    for (const role of (c.role ?? "").split(",").map((r) => r.trim().toLowerCase())) {
      const label = ROLES[role];
      if (!label) continue;
      const list = byRole.get(label) ?? [];
      if (!list.includes(c.name)) list.push(c.name);
      byRole.set(label, list);
    }
  }
  const details = [...new Set(Object.values(ROLES))]
    .filter((label) => byRole.has(label))
    .map((label) => ({ label, value: byRole.get(label)!.join(", ") }));
  const characters = (detail?.character_credits ?? []).slice(0, 12).map((c) => c.name);
  if (characters.length > 0) details.push({ label: "Personnages", value: characters.join(", ") + ((detail?.character_credits?.length ?? 0) > 12 ? "…" : "") });

  return (
    <UnitView
      type="comic"
      work={{ title, href: ficheHref("comic", p.id), backdrop: stored.media?.backdropUrl ?? null }}
      code={`#${issue.label}`}
      title={issue.name ?? `Numéro ${issue.label}`}
      image={issue.coverUrl ? { url: issue.coverUrl, shape: "poster" } : null}
      meta={issue.date ? [dateLabel(issue.date)] : []}
      overview={stripHtml(detail?.description) ?? detail?.deck?.trim() ?? null}
      details={details}
      actions={entryId !== null && number !== null ? <IssueActions key={issue.read?.logId ?? "non-lu"} entryId={entryId} issue={issue} number={number} /> : null}
      logs={logs}
      friends={friends}
      prev={prev}
      next={next}
      source={issue.url ? { href: issue.url, label: "Voir sur Comic Vine" } : null}
    />
  );
}
