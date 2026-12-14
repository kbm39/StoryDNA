import Link from "next/link";
import { getManuscriptMeta } from "@/lib/reviews";
import EditChoicesQueue from "../EditChoicesQueue";
import EditorialOrderGuide from "../EditorialOrderGuide";
import { loadStepStatus } from "./step-status";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function EditorsOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  const manuscript = await getManuscriptMeta(id);
  const status = await loadStepStatus(id, manuscript?.current_version_id ?? null);
  return (
    <div>
      <Link
        href={`/manuscripts/${id}/editors/editor-in-chief`}
        className="mb-4 block rounded-lg border border-accent/40 bg-accent/5 p-3 text-sm hover:bg-accent/10"
      >
        <span className="font-medium">Start with the Editor-in-Chief.</span> Tell it what this pass is
        for, and it recommends which experts this book needs, in what order.
      </Link>
      <EditorialOrderGuide status={status} linkBase={`/manuscripts/${id}/editors`} />
      <EditChoicesQueue manuscriptId={id} />
    </div>
  );
}
