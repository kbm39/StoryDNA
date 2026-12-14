import EditChoicesQueue from "../../EditChoicesQueue";
import SectionIntro from "../SectionIntro";
import LawEnforcementRunner from "./LawEnforcementRunner";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";
import ScenesPanel from "../ScenesPanel";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function LawEnforcementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="US Law Enforcement Expert">
        Reads the book the way a veteran detective and FBI special agent would: which agency would really
        run the case, warrants, arrests, evidence and chain of custody, interrogations, ranks and titles,
        use-of-force rules, and what a prosecutor decides. Each problem comes with what would really happen and
        one or two rewrites, or a question when the fix is a story decision. A case log follows every warrant,
        piece of evidence and arrest from chapter to chapter. Pick the fixes you want, then download your Word
        file with every choice as a tracked change.
      </SectionIntro>
      <ScenesPanel manuscriptId={id} expertKey="us_law_enforcement" />
      <LawEnforcementRunner manuscriptId={id} />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
