/**
 * Line Editor dry-run scenarios — handoff-brief fixtures only.
 * No live manuscript generation. No provider calls.
 */

import type { LineBrief } from "./contracts.ts";
import { FIXTURE_HANDOFF_BRIEF } from "./fixtures.ts";

export const LINE_EDITOR_DRY_RUN_SCENARIOS = ["handoff_brief", "empty_intake"] as const;

export type LineEditorDryRunScenario = (typeof LINE_EDITOR_DRY_RUN_SCENARIOS)[number];

const EMPTY_BRIEF: LineBrief = {
  ...FIXTURE_HANDOFF_BRIEF,
  entry_count: 0,
  entries: [],
  memo_section_excerpts: [],
  next_best_action: "Empty intake fixture.",
};

const SCENARIO_BRIEFS: Record<LineEditorDryRunScenario, LineBrief> = {
  handoff_brief: FIXTURE_HANDOFF_BRIEF,
  empty_intake: EMPTY_BRIEF,
};

export function isLineEditorDryRunScenario(
  value: string | undefined,
): value is LineEditorDryRunScenario {
  return value != null && (LINE_EDITOR_DRY_RUN_SCENARIOS as readonly string[]).includes(value);
}

export function briefForLineEditorDryRun(scenario: string | undefined): LineBrief {
  const key: LineEditorDryRunScenario = isLineEditorDryRunScenario(scenario)
    ? scenario
    : "handoff_brief";
  return SCENARIO_BRIEFS[key];
}
