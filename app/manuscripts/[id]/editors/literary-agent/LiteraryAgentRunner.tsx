"use client";

import { useRouter } from "next/navigation";
import type { RevisionGenerationStatus } from "@/app/actions/agent-revisions";
import RunAgentReviewButton from "../../RunAgentReviewButton";

export default function LiteraryAgentRunner(props: {
  manuscriptId: string;
  hasReview: boolean;
  generationStatus: RevisionGenerationStatus;
  workflowEnabled: boolean;
  hasActiveWorkflow: boolean;
}) {
  const router = useRouter();
  return <RunAgentReviewButton {...props} onWorkflowStarted={() => router.refresh()} />;
}
