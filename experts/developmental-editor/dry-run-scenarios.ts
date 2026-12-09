/**
 * Developmental Editor dry-run scenarios — handoff-brief fixtures only.
 * No live manuscript generation. No provider calls.
 */

import type { DevelopmentalBrief } from "./contracts.ts";
import { FIXTURE_HANDOFF_BRIEF } from "./fixtures.ts";

export const DEVELOPMENTAL_EDITOR_DRY_RUN_SCENARIOS = [
  "handoff_brief",
  "empty_intake",
] as const;

export type DevelopmentalEditorDryRunScenario =
  (typeof DEVELOPMENTAL_EDITOR_DRY_RUN_SCENARIOS)[number];

const EMPTY_BRIEF: DevelopmentalBrief = {
  ...FIXTURE_HANDOFF_BRIEF,
  entry_count: 0,
  entries: [],
  memo_section_excerpts: [],
  next_best_action: "Empty intake fixture.",
};

const SCENARIO_BRIEFS: Record<DevelopmentalEditorDryRunScenario, DevelopmentalBrief> = {
  handoff_brief: FIXTURE_HANDOFF_BRIEF,
  empty_intake: EMPTY_BRIEF,
};

export function isDevelopmentalEditorDryRunScenario(
  value: string | undefined,
): value is DevelopmentalEditorDryRunScenario {
  return (
    value != null &&
    (DEVELOPMENTAL_EDITOR_DRY_RUN_SCENARIOS as readonly string[]).includes(value)
  );
}

export function briefForDevelopmentalEditorDryRun(
  scenario: string | undefined,
): DevelopmentalBrief {
  const key: DevelopmentalEditorDryRunScenario = isDevelopmentalEditorDryRunScenario(scenario)
    ? scenario
    : "handoff_brief";
  return SCENARIO_BRIEFS[key];
}
