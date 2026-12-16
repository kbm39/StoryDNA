import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsFromEditorialIssues, findingsFromReviewJson } from "./consolidate.ts";
import {
  applyVerdicts,
  buildVerifyUserPrompt,
  findingsToVerify,
  manuscriptWindows,
  mergeVerdicts,
  parseVerifyVerdicts,
  quoteInManuscript,
} from "./verify-findings.ts";

const MS = [
  "James raised the rifle and sighted on the shoulder.",
  "“You could have taken the kill shot,” Castellano said. “You didn’t.”",
  "Second headshot. Two down in less than two seconds.",
].join("\n\n");

const la = findingsFromEditorialIssues([
  { text: "James never earns a costly confrontation with Castellano.", area: "ending", severity: "HIGH", source_section: "Ending", owning_reviewer: null },
]);
const mil = findingsFromReviewJson("military_expert", [{ title: "Two headshots claimed, one shown", observation: "Only one shot appears." }]);

test("quoteInManuscript ignores curly quotes, case and spacing", () => {
  assert.ok(quoteInManuscript("\"You could have taken the kill shot,\" Castellano said.", MS));
  assert.ok(!quoteInManuscript("James shot him in the head.", MS));
  assert.ok(!quoteInManuscript("James", MS), "very short quotes do not count");
});

test("parseVerifyVerdicts drops invented quotes and unknown refs", () => {
  const raw = JSON.stringify({
    verdicts: [
      { ref: "la-1", verdict: "contradicted", quote: "You could have taken the kill shot, Castellano said. You didn’t.", why: "The cellar standoff is the confrontation." },
      { ref: "mil-1", verdict: "contradicted", quote: "James fired twice into the man’s head.", why: "made up" },
      { ref: "zz-9", verdict: "partly", quote: "Second headshot. Two down in less than two seconds.", why: "unknown ref" },
    ],
  });
  const v = parseVerifyVerdicts(raw, new Set(["la-1", "mil-1"]), MS);
  assert.deepEqual(v.map((x) => x.ref), ["la-1"]);
});

test("contradicted findings are set aside with their quote; partly ones stay annotated", () => {
  const verdicts = mergeVerdicts([
    { ref: "la-1", verdict: "partly", quote: "q1 is long enough here", why: "a" },
    { ref: "la-1", verdict: "contradicted", quote: "Second headshot. Two down in less than two seconds.", why: "b" },
    { ref: "mil-1", verdict: "partly", quote: "Second headshot. Two down in less than two seconds.", why: "Two are shown." },
  ]);
  const { kept, setAside } = applyVerdicts([...la, ...mil], verdicts);
  assert.deepEqual(setAside.map((s) => s.ref), ["la-1"]);
  assert.ok(setAside[0]!.reason.includes("Second headshot."));
  assert.ok(setAside[0]!.reason.includes("Overrule"));
  assert.equal(kept.length, 1);
  assert.ok(kept[0]!.observation.includes("Fact check"));
});

test("manuscriptWindows splits on paragraph boundaries and keeps every paragraph", () => {
  const w = manuscriptWindows(MS, 60);
  assert.ok(w.length >= 2);
  assert.equal(w.join("\n\n").split("\n\n").length, 3);
});

test("only story and scene findings are checked; the prompt carries the window", () => {
  const line = findingsFromReviewJson("line_editor", [{ title: "Tag clutter", observation: "x" }]);
  assert.deepEqual(findingsToVerify([...la, ...line]).map((f) => f.ref), ["la-1"]);
  const p = buildVerifyUserPrompt({ title: "Book", windowIndex: 0, windowCount: 2, windowText: MS, findings: la });
  assert.ok(p.includes("SECTION 1 OF 2") && p.includes("[la-1]"));
});
