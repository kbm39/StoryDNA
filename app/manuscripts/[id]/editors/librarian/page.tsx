import ExpertChapterRunner from "../ExpertChapterRunner";
import SectionIntro from "../SectionIntro";
import { SavedSpecialistReviews } from "../SavedReviews";
import EditChoicesQueue from "../../EditChoicesQueue";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function LibrarianPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Librarian">
        A specialist for factual accuracy: places, history, institutions and details a reader could
        check. Run it when a finding needs research.
      </SectionIntro>
      <ExpertChapterRunner manuscriptId={id} expert="librarian" />
      <SavedSpecialistReviews manuscriptId={id} table="librarian_draft_reviews" expertKey="librarian" title="Saved Librarian findings" />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
