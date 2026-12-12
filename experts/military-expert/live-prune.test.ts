import { test } from "node:test";
import assert from "node:assert/strict";
import { extractMilitaryExpertJson } from "./live-model-output.ts";

const good = {
  finding_id: "F1", category: "tactics", title: "t", observation: "o", confidence: "medium", severity: "minor",
  realism_status: "plausible_but_unusual", recommendation: "r", recommendation_type: "clarify",
  preservation_note: "p", operational_impact: "i", manuscript_evidence: [{ excerpt: "He moved." }],
  contrary_evidence: [], uncertainty_note: "No contrary evidence was found in the supplied scope.",
};

test("a well-formed review drops a finding with malformed contrary evidence instead of failing", () => {
  const bad = { ...good, finding_id: "F2", contrary_evidence: ["a bare string"], uncertainty_note: undefined };
  const out = extractMilitaryExpertJson(JSON.stringify({ summary: "s", findings: [good, bad] }));
  assert.equal(out.ok, true);
  const findings = (out as { value: { findings: Array<{ finding_id: string }> } }).value.findings;
  assert.deepEqual(findings.map((f) => f.finding_id), ["F1"]);
});
