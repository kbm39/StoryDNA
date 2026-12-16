import { loadStoryBible } from "@/app/actions/story-bible";
import { KIND_SPECS } from "@/lib/story-bible/kinds";
import SectionIntro from "../SectionIntro";
import { ArchivistRunner, KindSection, SectionEditor } from "./StoryBibleClient";
import AskArchivist from "./AskArchivist";
import LedgerImport from "./LedgerImport";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function StoryBiblePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  const loaded = await loadStoryBible(id);
  if (!loaded.ok) {
    return <p className="text-sm text-red-700">{loaded.error}</p>;
  }
  const { bible, entries, lastRun } = loaded;
  const proposedCount = entries.filter((e) => e.status === "proposed").length;
  return (
    <div>
      <SectionIntro title={bible.title}>
        {bible.series_id
          ? "One bible for the whole series. Every book in the series reads from and adds to it."
          : "This book is not in a series, so it has its own bible."}{" "}
        {proposedCount > 0
          ? `${proposedCount} Archivist proposals are waiting for your decision.`
          : "Confirmed entries are canon; the editors will check against them."}
      </SectionIntro>
      <AskArchivist manuscriptId={id} />
      <LedgerImport manuscriptId={id} />
      <ArchivistRunner manuscriptId={id} lastRun={lastRun} />
      <SectionEditor manuscriptId={id} section="overview" title="Series overview" initial={bible.overview} />
      <KindSection manuscriptId={id} kind="flag" entries={entries.filter((e) => e.kind === "flag")} />
      <SectionEditor manuscriptId={id} section="continuity_flags" title="Continuity flags" initial={bible.continuity_flags} />
      <SectionEditor manuscriptId={id} section="revisions_baked_in" title="Revisions baked in" initial={bible.revisions_baked_in} />
      {KIND_SPECS.filter((k) => k.kind !== "flag").map((k) => (
        <KindSection key={k.kind} manuscriptId={id} kind={k.kind} entries={entries.filter((e) => e.kind === k.kind)} />
      ))}
      <SectionEditor manuscriptId={id} section="open_threads" title="Continuity and open threads" initial={bible.open_threads} />
    </div>
  );
}
