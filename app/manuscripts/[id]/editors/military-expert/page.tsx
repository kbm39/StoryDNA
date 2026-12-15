import ExpertChapterRunner from "../ExpertChapterRunner";
import SectionIntro from "../SectionIntro";
import { SavedSpecialistReviews } from "../SavedReviews";
import EditChoicesQueue from "../../EditChoicesQueue";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";
import ScenesPanel from "../ScenesPanel";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function MilitaryExpertPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Military Expert">
        A specialist for military procedure, weapons, tactics and rank. Run it when the Literary Agent
        or the Developmental Editor flags something in this area.
      </SectionIntro>
      <ScenesPanel manuscriptId={id} expertKey="military_expert" />
      <ExpertChapterRunner manuscriptId={id} expert="military_expert" />
      <SavedSpecialistReviews manuscriptId={id} table="military_expert_draft_reviews" expertKey="military_expert" title="Saved Military Expert findings" />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
