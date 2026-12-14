import EditChoicesQueue from "../../EditChoicesQueue";
import SectionIntro from "../SectionIntro";
import HumanizerRunner from "./HumanizerRunner";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function HumanizerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Humanizer">
        Finds sentences that read as machine-written, such as contrasts nobody asked for, lines that
        restate what a scene already showed, stock similes and dashes, and proposes two rewrites for
        each. Dialogue keeps your characters&apos; voice. Pick the fixes you want, then download your
        Word file with every choice as a tracked change. Best run after the Line Editor.
      </SectionIntro>
      <HumanizerRunner manuscriptId={id} />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
