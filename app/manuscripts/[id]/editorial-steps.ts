export interface EditorialStepStatus {
  literaryAgentDone: boolean;
  developmentalEditorRuns: number;
  lineEditorRuns: number;
}

export type StepKey = "literary_agent" | "developmental_editor" | "line_editor";

/** Publishing-house order: Literary Agent, Developmental Editor, Line Editor. */
export function nextEditorialStep(status: EditorialStepStatus): StepKey | null {
  if (!status.literaryAgentDone) return "literary_agent";
  if (status.developmentalEditorRuns === 0) return "developmental_editor";
  if (status.lineEditorRuns === 0) return "line_editor";
  return null;
}
