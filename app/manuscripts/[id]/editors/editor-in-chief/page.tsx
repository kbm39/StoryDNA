import SectionIntro from "../SectionIntro";
import EicReportPanel from "./EicReportPanel";
import EditChoicesQueue from "../../EditChoicesQueue";
import TeamPlanner from "./TeamPlanner";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function EditorInChiefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Editor-in-Chief">
        Start here. Tell the Editor-in-Chief what this pass is for. It reads the book, your series
        bible and the reports already on file, then recommends which experts to run, in what order,
        and what each should focus on. When they have run, it turns all their findings into one
        revision plan. It does not edit the book itself, and you decide what runs.
      </SectionIntro>
      <TeamPlanner manuscriptId={id} />
      <EicReportPanel manuscriptId={id} />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
