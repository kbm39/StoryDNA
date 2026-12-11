import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTeamPlanUserPrompt,
  EXPERT_ROSTER,
  estimateExpertCostUsd,
  parseTeamPlan,
  sampleManuscript,
  TEAM_PLAN_SYSTEM,
} from "./team-plan.ts";

test("parses steps in order, drops unknown and duplicate experts, lists the rest as skipped", () => {
  const raw = JSON.stringify({
    summary: "This book needs structure first — then the sentences.",
    steps: [
      { expert_key: "developmental_editor", reason: "Act two sags.", focus: "Midpoint." },
      { expert_key: "made_up_expert", reason: "x", focus: "y" },
      { expert_key: "line_editor", reason: "Prose is dense.", focus: "Dialogue tags." },
      { expert_key: "developmental_editor", reason: "dup", focus: "dup" },
    ],
    skipped: [{ expert_key: "military_expert", reason: "No military content." }],
  });
  const plan = parseTeamPlan(raw, 30)!;
  assert.deepEqual(plan.steps.map((s) => s.expert_key), ["developmental_editor", "line_editor"]);
  assert.deepEqual(plan.steps.map((s) => s.order), [1, 2]);
  assert.equal(plan.steps[1]!.estimated_cost_usd, 30);
  assert.equal(plan.estimated_total_usd, 32);
  assert.doesNotMatch(plan.summary, /[–—]/);
  const all = [...plan.steps.map((s) => s.expert_key), ...plan.skipped.map((s) => s.expert_key)].sort();
  assert.deepEqual(all, EXPERT_ROSTER.map((e) => e.key).sort());
  assert.equal(plan.skipped.find((s) => s.expert_key === "military_expert")!.reason, "No military content.");
});

test("returns null for output with no JSON", () => {
  assert.equal(parseTeamPlan("I cannot help with that.", 10), null);
});

test("batch experts cost per two chapters; flat experts cost once", () => {
  const le = EXPERT_ROSTER.find((e) => e.key === "line_editor")!;
  const la = EXPERT_ROSTER.find((e) => e.key === "literary_agent")!;
  assert.equal(estimateExpertCostUsd(le, 31), 32);
  assert.equal(estimateExpertCostUsd(la, 31), 5);
});

test("prompt carries the goal, prior runs and roster; system prompt has no dashes", () => {
  const prompt = buildTeamPlanUserPrompt({
    title: "The Reckoning",
    wordCount: 120000,
    seriesTitle: "Hold Fast",
    seriesOrder: 1,
    chapterTitles: ["PROLOGUE", "CHAPTER ONE"],
    excerpt: "Helmand, 2011.",
    bibleSummary: "Cole and Ari.",
    priorRuns: [{ expertKey: "literary_agent", runs: 2, lastRunAt: "2026-12-01", onCurrentVersion: true }],
    intentKey: "agent_submission",
    authorNote: "Going to agents in January.",
  });
  assert.match(prompt, /Query or agent submission/);
  assert.match(prompt, /literary_agent: 2 saved run\(s\).*current draft/);
  assert.match(prompt, /military_expert \(Military Expert\)/);
  assert.doesNotMatch(TEAM_PLAN_SYSTEM, /[–—]/);
});

test("sample keeps short books whole and samples long ones", () => {
  assert.equal(sampleManuscript("short"), "short");
  const long = "a".repeat(100_000);
  assert.ok(sampleManuscript(long).length < 33_000);
});
