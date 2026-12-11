import { getManuscriptMeta } from "@/lib/reviews";
import EditChoicesQueue from "../EditChoicesQueue";
import EditorialOrderGuide from "../EditorialOrderGuide";
import { loadStepStatus } from "./step-status";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function EditorsOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const manuscript = await getManuscriptMeta(id);
  const status = await loadStepStatus(id, manuscript?.current_version_id ?? null);
  return (
    <div>
      <EditorialOrderGuide status={status} linkBase={`/manuscripts/${id}/editors`} />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
