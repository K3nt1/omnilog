// Toutes les nouveautés, version par version (les mêmes notes que la popup après chaque mise à jour).
import type { Metadata } from "next";
import { PageHero, ReseauPage } from "@/components/ambiance/Reseau";
import { SectionCard } from "@/components/SectionCard";
import { NotesBody } from "@/components/WhatsNew";
import { requirePageUser } from "@/lib/auth";
import { RELEASE_NOTES } from "@/lib/nouveautes";
import { APP_VERSION } from "@/lib/version";

export const metadata: Metadata = { title: "Nouveautés" };

const dateLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function NewsPage() {
  await requirePageUser();
  return (
    <ReseauPage width="max-w-3xl">
      <PageHero title="Nouveautés">
        Ce qui a changé dans Omnilog, mise à jour après mise à jour. Tu es sur la version {APP_VERSION}.
      </PageHero>
      <div className="space-y-6">
        {RELEASE_NOTES.map((notes) => (
          <SectionCard key={notes.version} title={`Version ${notes.version}${notes.date ? ` · ${dateLabel(notes.date)}` : ""}`}>
            <NotesBody notes={notes} />
          </SectionCard>
        ))}
        <p className="text-sm text-white/60">
          Les versions d&apos;avant la 1.0 :{" "}
          <a href="https://github.com/K3nt1/omnilog/blob/main/CHANGELOG.md" target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">
            journal des modifications ↗
          </a>
        </p>
      </div>
    </ReseauPage>
  );
}
