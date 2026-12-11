"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RevisionGenerationStatus } from "@/app/actions/agent-revisions";
import type { WorkflowClientView } from "@/app/actions/editorial-workflows";
import ExpertTeamSelector, {
  type SelectedExpertKeys,
} from "@/app/components/reviews/ExpertTeamSelector.tsx";
import {
  createDefaultExpertSelection,
  hasLaunchableSelection,
  hasNonLiteraryAgentLaunchableSelection,
  isDevelopmentalEditorSelected,
  isLibrarianSelected,
  isLineEditorSelected,
  isMilitaryExpertSelected,
  shouldStartLiteraryAgentWorkflow,
  toggleExpertSelection,
} from "@/lib/expert-team-selection.ts";
import EditChoicesQueue from "./EditChoicesQueue";
import EditorialOrderGuide, { type EditorialStepStatus } from "./EditorialOrderGuide";
import WholeBookLineEditor from "./WholeBookLineEditor";
import ExecuteDevelopmentalEditorPanel from "./ExecuteDevelopmentalEditorPanel";
import ExecuteLibrarianPanel from "./ExecuteLibrarianPanel";
import ExecuteLineEditorPanel from "./ExecuteLineEditorPanel";
import ExecuteMilitaryExpertPanel from "./ExecuteMilitaryExpertPanel";
import RunAgentReviewButton from "./RunAgentReviewButton";
import PublishingWorkflowCard from "./PublishingWorkflowCard";

export default function LiteraryAgentPublishingSection({
  manuscriptId,
  hasReview,
  generationStatus,
  workflowEnabled,
  initialActiveWorkflow,
  stepStatus,
}: {
  manuscriptId: string;
  hasReview: boolean;
  generationStatus: RevisionGenerationStatus;
  workflowEnabled: boolean;
  initialActiveWorkflow: WorkflowClientView | null;
  stepStatus?: EditorialStepStatus;
}) {
  const router = useRouter();
  const [selectedExperts, setSelectedExperts] = useState<SelectedExpertKeys>(() =>
    createDefaultExpertSelection(),
  );

  const hasActive =
    Boolean(initialActiveWorkflow) &&
    !initialActiveWorkflow!.isTerminal &&
    ["queued", "preparing", "running", "waiting", "paused"].includes(initialActiveWorkflow!.status);

  function openStep(key: "literary_agent" | "developmental_editor" | "line_editor") {
    if (!selectedExperts.has(key)) {
      setSelectedExperts(toggleExpertSelection(selectedExperts, key));
    }
    const anchor =
      key === "developmental_editor"
        ? "developmental-editor-execute"
        : key === "line_editor"
          ? "line-editor-whole-book"
          : "expert-team-heading";
    // Wait a frame so a newly selected panel has mounted before scrolling.
    requestAnimationFrame(() =>
      setTimeout(
        () => document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }),
        50,
      ),
    );
  }

  return (
    <>
      <EditorialOrderGuide
        status={stepStatus ?? { literaryAgentDone: hasReview, developmentalEditorRuns: 0, lineEditorRuns: 0 }}
        onOpenStep={openStep}
      />
      <EditChoicesQueue manuscriptId={manuscriptId} />
      <ExpertTeamSelector
        selectedExperts={selectedExperts}
        onSelectedExpertsChange={setSelectedExperts}
      />
      {initialActiveWorkflow && (
        <PublishingWorkflowCard
          key={initialActiveWorkflow.id}
          initialWorkflow={initialActiveWorkflow}
        />
      )}
      <RunAgentReviewButton
        manuscriptId={manuscriptId}
        hasReview={hasReview}
        generationStatus={generationStatus}
        workflowEnabled={workflowEnabled}
        hasActiveWorkflow={hasActive}
        literaryAgentSelected={shouldStartLiteraryAgentWorkflow(selectedExperts)}
        hasLaunchableSelection={hasLaunchableSelection(selectedExperts)}
        otherExpertsSelected={hasNonLiteraryAgentLaunchableSelection(selectedExperts)}
        developmentalEditorSelected={isDevelopmentalEditorSelected(selectedExperts)}
        lineEditorSelected={isLineEditorSelected(selectedExperts)}
        militaryExpertSelected={isMilitaryExpertSelected(selectedExperts)}
        librarianSelected={isLibrarianSelected(selectedExperts)}
        onWorkflowStarted={() => {
          router.refresh();
        }}
      />
      {isDevelopmentalEditorSelected(selectedExperts) ? (
        <ExecuteDevelopmentalEditorPanel manuscriptId={manuscriptId} />
      ) : null}
      {isLineEditorSelected(selectedExperts) ? (
        <>
          <WholeBookLineEditor manuscriptId={manuscriptId} />
          <ExecuteLineEditorPanel manuscriptId={manuscriptId} />
        </>
      ) : null}
      {isMilitaryExpertSelected(selectedExperts) ? (
        <ExecuteMilitaryExpertPanel manuscriptId={manuscriptId} />
      ) : null}
      {isLibrarianSelected(selectedExperts) ? (
        <ExecuteLibrarianPanel manuscriptId={manuscriptId} />
      ) : null}
    </>
  );
}
