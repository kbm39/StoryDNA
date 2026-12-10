import {
  ARCHIVIST_WORKFLOW_PHASES,
  DEVELOPMENTAL_EDITOR_WORKFLOW_PHASES,
  LINE_EDITOR_WORKFLOW_PHASES,
  LIBRARIAN_WORKFLOW_PHASES,
  MILITARY_EXPERT_WORKFLOW_PHASES,
  type ArchivistWorkflowPhase,
  type DevelopmentalEditorWorkflowPhase,
  type LineEditorWorkflowPhase,
  type LibrarianWorkflowPhase,
  type MilitaryExpertWorkflowPhase,
} from "./types.ts";

/** Author-facing Archivist phase labels — distinct from Literary Agent INTERNAL_PHASES. */
export const ARCHIVIST_PHASE_LABELS: Record<ArchivistWorkflowPhase, string> = {
  queued: "Queued",
  validating: "Checking manuscript identity",
  preparing: "Preparing continuity context",
  extract_observations: "Extracting observations",
  within_book_check: "Checking within-book continuity",
  series_canon_check: "Checking series canon",
  conflict_review: "Reviewing conflicts",
  publishing: "Preparing results",
  completed: "Complete",
};

export const DEVELOPMENTAL_EDITOR_PHASE_LABELS: Record<
  DevelopmentalEditorWorkflowPhase,
  string
> = {
  queued: "Queued",
  validating: "Checking manuscript identity",
  preparing: "Preparing developmental intake",
  intake_from_handoff: "Reading Literary Agent handoff brief",
  normalize: "Normalizing draft findings",
  validate: "Validating draft review",
  publishing: "Preparing non-authoritative draft",
  completed: "Complete",
};

export const LINE_EDITOR_PHASE_LABELS: Record<LineEditorWorkflowPhase, string> = {
  queued: "Queued",
  validating: "Checking manuscript identity",
  preparing: "Preparing line intake",
  intake_from_handoff: "Reading Literary Agent handoff brief",
  normalize: "Normalizing draft findings",
  validate: "Validating draft review",
  publishing: "Preparing non-authoritative draft",
  completed: "Complete",
};

export const MILITARY_EXPERT_PHASE_LABELS: Record<MilitaryExpertWorkflowPhase, string> = {
  queued: "Queued",
  validating: "Checking manuscript identity",
  preparing: "Preparing military realism review",
  intake_from_handoff: "Preparing manuscript excerpt",
  normalize: "Normalizing draft findings",
  validate: "Validating draft review",
  publishing: "Preparing non-authoritative draft",
  completed: "Complete",
};

export const LIBRARIAN_PHASE_LABELS: Record<LibrarianWorkflowPhase, string> = {
  queued: "Queued",
  validating: "Checking manuscript identity",
  preparing: "Preparing research accuracy review",
  intake_from_handoff: "Preparing manuscript excerpt",
  normalize: "Normalizing draft findings",
  validate: "Validating draft review",
  publishing: "Preparing non-authoritative draft",
  completed: "Complete",
};

export function archivistPhaseLabel(phase: ArchivistWorkflowPhase): string {
  return ARCHIVIST_PHASE_LABELS[phase];
}

export function developmentalEditorPhaseLabel(
  phase: DevelopmentalEditorWorkflowPhase,
): string {
  return DEVELOPMENTAL_EDITOR_PHASE_LABELS[phase];
}

export function lineEditorPhaseLabel(phase: LineEditorWorkflowPhase): string {
  return LINE_EDITOR_PHASE_LABELS[phase];
}

export function militaryExpertPhaseLabel(phase: MilitaryExpertWorkflowPhase): string {
  return MILITARY_EXPERT_PHASE_LABELS[phase];
}

export function librarianPhaseLabel(phase: LibrarianWorkflowPhase): string {
  return LIBRARIAN_PHASE_LABELS[phase];
}

export function phasesForExpert(expertKey: string): readonly string[] {
  if (expertKey === "archivist") return ARCHIVIST_WORKFLOW_PHASES;
  if (expertKey === "developmental_editor") return DEVELOPMENTAL_EDITOR_WORKFLOW_PHASES;
  if (expertKey === "line_editor") return LINE_EDITOR_WORKFLOW_PHASES;
  if (expertKey === "military_expert") return MILITARY_EXPERT_WORKFLOW_PHASES;
  if (expertKey === "librarian") return LIBRARIAN_WORKFLOW_PHASES;
  return [];
}
