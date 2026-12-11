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
