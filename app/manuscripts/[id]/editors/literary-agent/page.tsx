import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { getManuscriptMeta, listReviews } from "@/lib/reviews";
import { resolveAuthoritativeReviewFromList } from "@/lib/authoritative-review-display";
import { memoContentForDisplay } from "@/lib/review-display";
import { getEditorialIssues, getRevisionCandidates } from "@/lib/agent-revisions";
import { buildLiteraryAgentHandoffPlanFromRecords } from "@/lib/literary-agent-handoff";
import { getRevisionGenerationStatus } from "@/app/actions/agent-revisions";
import {
  getActivePublishingWorkflow,
  isPublishingWorkflowAvailable,
} from "@/app/actions/editorial-workflows";
import LiteraryAgentHandoffPreview from "../../LiteraryAgentHandoffPreview";
import PublishingWorkflowCard from "../../PublishingWorkflowCard";
import SectionIntro from "../SectionIntro";
import LiteraryAgentRunner from "./LiteraryAgentRunner";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function LiteraryAgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  const manuscript = await getManuscriptMeta(id);
  if (!manuscript) notFound();

  const [reviews, issues, candidates, genStatus, workflowEnabled, activeWorkflow] = await Promise.all([
    listReviews(id),
    getEditorialIssues(id),
    getRevisionCandidates(id),
    getRevisionGenerationStatus(id),
    isPublishingWorkflowAvailable(),
    getActivePublishingWorkflow(id),
  ]);
  const resolved = resolveAuthoritativeReviewFromList({
    manuscriptId: id,
    currentVersionId: manuscript.current_version_id ?? null,
    reviews,
    reviewerType: "commercial",
  });
  const memo = resolved.ok ? memoContentForDisplay(resolved.review.content) : null;
  const plan =
    issues.length > 0
      ? buildLiteraryAgentHandoffPlanFromRecords({ issues, candidates, memoContent: memo })
      : null;
  const hasActive =
    Boolean(activeWorkflow) &&
    !activeWorkflow!.isTerminal &&
    ["queued", "preparing", "running", "waiting", "paused"].includes(activeWorkflow!.status);

  return (
    <div>
      <SectionIntro title="Literary Agent">
        Step 1. Reads the manuscript the way an acquiring agent would, grades it, and sorts every issue
        to the editor who should handle it.
      </SectionIntro>
      {activeWorkflow && (
        <PublishingWorkflowCard key={activeWorkflow.id} initialWorkflow={activeWorkflow} />
      )}
      <LiteraryAgentRunner
        manuscriptId={id}
        hasReview={resolved.ok}
        generationStatus={genStatus}
        workflowEnabled={workflowEnabled}
        hasActiveWorkflow={hasActive}
      />
      {plan && (
        <div className="mt-6">
          <LiteraryAgentHandoffPreview plan={plan} />
        </div>
      )}
      {memo ? (
        <article className="mt-6 rounded-lg border border-black/10 bg-paper p-4 dark:border-white/15 dark:bg-white/5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Acquisitions memo</h3>
            <Link href={`/manuscripts/${id}#reviews`} className="text-xs text-accent hover:underline">
              Grade details and history
            </Link>
          </div>
          <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:font-semibold">
            <ReactMarkdown>{memo}</ReactMarkdown>
          </div>
        </article>
      ) : (
        <p className="mt-6 text-sm text-black/60 dark:text-white/60">
          No Literary Agent review for the current version yet. Run it above to start the editorial review.
        </p>
      )}
    </div>
  );
}
