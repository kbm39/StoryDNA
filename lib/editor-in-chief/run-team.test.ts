import { test } from "node:test";
import assert from "node:assert/strict";
import { canAffordJob, chapterBatches, planTeamJobs } from "./run-team.ts";
import type { TeamPlanStep } from "./team-plan.ts";

const step = (expert_key: string, name: string, order: number): TeamPlanStep => ({
  expert_key, name, path: "", order, reason: "", focus: "", estimated_cost_usd: 2,
});
const chapters = [
  { index: 0, title: "PROLOGUE" },
  { index: 1, title: "CHAPTER ONE" },
  { index: 2, title: "CHAPTER TWO" },
];

test("batches chapters two at a time with readable labels", () => {
  assert.deepEqual(chapterBatches(chapters), [
    { indices: [0, 1], label: "PROLOGUE to CHAPTER ONE" },
    { indices: [2], label: "CHAPTER TWO" },
  ]);
});

test("whole-book experts get one job; batched experts cover every chapter in plan order", () => {
  const jobs = planTeamJobs(
    [step("developmental_editor", "Developmental Editor", 1), step("line_editor", "Line Editor", 2), step("humanizer", "Humanizer", 3)],
    { line_editor: chapters, humanizer: [] },
  );
  assert.deepEqual(jobs.map((j) => j.id), ["developmental_editor", "line_editor:0", "line_editor:1", "humanizer:0"]);
  assert.deepEqual(jobs[2]!.chapter_indices, [2]);
  assert.equal(jobs[3]!.label, "Whole book");
});

test("budget check leaves room for one more job's cap", () => {
  assert.equal(canAffordJob(7.5, 10), true);
  assert.equal(canAffordJob(8.5, 10), false);
});

test("the Medical Expert runs two chapters at a time", () => {
  const chapters = [0, 1, 2].map((i) => ({ index: i, title: `Chapter ${i + 1}` }));
  const jobs = planTeamJobs([step("medical_expert", "Medical Expert", 1)], { medical_expert: chapters });
  assert.deepEqual(jobs.map((j) => j.id), ["medical_expert:0", "medical_expert:1"]);
  assert.deepEqual(jobs[1]!.chapter_indices, [2]);
});

test("a chapter scope limits batched experts and the Developmental Editor to the chosen chapters", () => {
  const jobs = planTeamJobs(
    [step("developmental_editor", "Developmental Editor", 1), step("line_editor", "Line Editor", 2), step("literary_agent", "Literary Agent", 3)],
    { line_editor: chapters },
    [2, 1],
  );
  assert.deepEqual(jobs.map((j) => j.id), ["developmental_editor", "line_editor:0", "literary_agent"]);
  assert.deepEqual(jobs[0]!.chapter_indices, [1, 2]);
  assert.equal(jobs[0]!.label, "Chosen chapters");
  assert.deepEqual(jobs[1]!.chapter_indices, [1, 2]);
  assert.equal(jobs[2]!.label, "Whole book");
});
