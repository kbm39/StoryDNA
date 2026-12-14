import EditChoicesQueue from "../../EditChoicesQueue";
import ExecuteLineEditorPanel from "../../ExecuteLineEditorPanel";
import WholeBookLineEditor from "../../WholeBookLineEditor";
import SectionIntro from "../SectionIntro";
import { SavedLineEditorReviews } from "../SavedReviews";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function LineEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Line Editor">
        Step 3. Sentences, dialogue, rhythm and cuts. Run the whole book, pick the options you want,
        then download your Word file with every choice as a tracked change.
      </SectionIntro>
      <WholeBookLineEditor manuscriptId={id} />
      <EditChoicesQueue manuscriptId={id} />
      <SavedLineEditorReviews manuscriptId={id} />
      <details className="mt-2">
        <summary className="cursor-pointer text-sm text-black/60 dark:text-white/60">
          Run on one or two chapters instead
        </summary>
        <div className="mt-3">
          <ExecuteLineEditorPanel manuscriptId={id} />
        </div>
      </details>
    </div>
  );
}
