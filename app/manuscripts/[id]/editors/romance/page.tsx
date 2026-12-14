import EditChoicesQueue from "../../EditChoicesQueue";
import SectionIntro from "../SectionIntro";
import RomanceRunner from "./RomanceRunner";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";
import ScenesPanel from "../ScenesPanel";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function RomancePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Romance Expert">
        Reads the romantic thread the way a romance editor would: the arc from first spark to payoff,
        chemistry shown rather than told, intimate dialogue, and pacing against the thriller plot. It also
        choreographs romantic scenes, staging who moves first, the approach, the touch and the pause so a
        reader can see the moment, while keeping clothing, setting and any injuries consistent. Pick a heat
        level for its rewrites: closed door, or open door but not explicit. A relationship log follows each
        couple from chapter to chapter. Pick the fixes you want, then download your Word file with every
        choice as a tracked change.
      </SectionIntro>
      <ScenesPanel manuscriptId={id} expertKey="romance_expert" />
      <RomanceRunner manuscriptId={id} />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
