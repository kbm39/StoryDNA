import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeDevelopmentalEditorReview } from "./normalization.ts";
import type { DevelopmentalEditorReview } from "./contracts.ts";

test("normalization tolerates findings with missing title, severity and excerpt", () => {
  const review = {
    priority: "High",
    summary: " ok ",
    strengths: ["a", 5, null],
    findings: [
      { issue_type: "pacing", observation: "Slow middle", manuscript_evidence: [{ locator: "Ch 9" }] },
      { finding_id: "x", title: "Arc", severity: 3, manuscript_evidence: "a quoted line" },
    ],
    priority_actions: [],
    deferred_to_specialists: [],
    next_step: "Revise",
    provenance: {},
  } as unknown as DevelopmentalEditorReview;
  const out = normalizeDevelopmentalEditorReview(review);
  assert.equal(out.findings.length, 2);
  assert.ok(out.findings.every((f) => typeof f.finding_id === "string" && f.finding_id.length > 0));
  assert.ok(out.findings.every((f) => typeof f.severity === "string"));
  assert.deepEqual(out.strengths, ["a", "5"]);
});

test("missing or synonym enum fields are coerced to allowed values", () => {
  const review = {
    priority: "High",
    summary: "s",
    strengths: ["a"],
    findings: [
      { title: "No type", observation: "o", recommendation: "r", severity: "high" },
      { title: "Plot", observation: "o", recommendation: "r", severity: "low", category: "Plot", confidence: "HIGH", recommendation_type: "Expand causality" },
    ],
    priority_actions: [],
    deferred_to_specialists: [],
    next_step: "n",
    provenance: {},
  } as unknown as DevelopmentalEditorReview;
  const out = normalizeDevelopmentalEditorReview(review);
  const byTitle = Object.fromEntries(out.findings.map((f) => [f.title, f]));
  assert.equal(byTitle["No type"]!.issue_type, "other");
  assert.equal(byTitle["No type"]!.confidence, "medium");
  assert.equal(byTitle["No type"]!.recommendation_type, "guidance_only");
  assert.equal(byTitle["Plot"]!.issue_type, "structure");
  assert.equal(byTitle["Plot"]!.confidence, "high");
  assert.equal(byTitle["Plot"]!.recommendation_type, "expand_causality");
});

test("a material finding without a success criterion gets one from its recommendation", () => {
  const review = {
    priority: "High", summary: "s", strengths: ["a"], next_step: "n", provenance: {},
    priority_actions: [], deferred_to_specialists: [],
    findings: [{ title: "T", observation: "o", recommendation: "Move the reveal to chapter 9.", severity: "high", issue_type: "structure" }],
  } as unknown as DevelopmentalEditorReview;
  const out = normalizeDevelopmentalEditorReview(review);
  assert.equal(out.findings[0]!.success_criterion, "Resolved when the revision does this: Move the reveal to chapter 9.");
});
