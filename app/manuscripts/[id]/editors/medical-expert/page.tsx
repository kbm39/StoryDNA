import EditChoicesQueue from "../../EditChoicesQueue";
import SectionIntro from "../SectionIntro";
import MedicalExpertRunner from "./MedicalExpertRunner";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";
import ScenesPanel from "../ScenesPanel";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function MedicalExpertPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Medical Expert">
        Checks whether what happens to bodies on the page could really happen: wounds and blood loss,
        field care, hospital and surgical care, drugs, recovery times, and what a medical examiner could
        tell. Each problem comes with what would really happen and one or two rewrites, or a question when
        the fix is a story decision. An injury tracker follows every wound from chapter to chapter, so a
        healed leg or a forgotten cast gets caught. Pick the fixes you want, then download your Word file
        with every choice as a tracked change.
      </SectionIntro>
      <ScenesPanel manuscriptId={id} expertKey="medical_expert" />
      <MedicalExpertRunner manuscriptId={id} />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
