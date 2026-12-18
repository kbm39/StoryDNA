import ExpertChapterRunner from "../ExpertChapterRunner";
import SectionIntro from "../SectionIntro";
import { SavedDevelopmentalReview } from "../SavedReviews";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";
import ScenesPanel from "../ScenesPanel";
import FactCheckPanel from "../../FactCheckPanel";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function DevelopmentalEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Developmental Editor">
        Step 2. Reads the whole manuscript in one pass for structure, pacing, character arcs and the
        shape of the opening, middle and ending. Run this before the Line Editor.
      </SectionIntro>
      <ScenesPanel manuscriptId={id} expertKey="developmental_editor" />
      <ExpertChapterRunner manuscriptId={id} expert="developmental_editor" />
      <FactCheckPanel manuscriptId={id} />
      <SavedDevelopmentalReview manuscriptId={id} />
    </div>
  );
}
