import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildEicReportUserPrompt,
  EIC_REPORT_SYSTEM,
  eicReportMarkdown,
  findingsFromBibleFlags,
  findingsFromEditorialIssues,
  findingsFromReviewJson,
  groupLineFindings,
  parseEicReport,
} from "./consolidate.ts";

const de = findingsFromReviewJson("developmental_editor", [
  { title: "Act two sags", observation: "Chapters 12 to 16 repeat.", severity: "HIGH", issue_type: "pacing", suggested_alternatives: ["Merge 13 and 14."] },
  { title: "Dialogue scene drags", observation: "Long talk.", issue_type: "scene_purpose" },
]);
const le = findingsFromReviewJson(
  "line_editor",
  [{ title: "Tag clutter", observation: "Too many tags.", manuscript_evidence: [{ excerpt: "he said", locator: "CHAPTER TWELVE" }], suggested_alternatives: ["said"] }],
  1,
);
const la = findingsFromEditorialIssues([
  { text: "The middle loses momentum. Readers will stall.", area: "pacing", severity: "high", source_section: "Act Two", owning_reviewer: "developmental", success_criterion: null },
]);
const arc = findingsFromBibleFlags([{ name: "Lior status", fields: { Detail: "Listed living, dies Day 2.", Where: "Ch. 11" } }]);
const all = [...la, ...de, ...le, ...arc];

test("normalizes refs and levels by expert", () => {
  assert.deepEqual(all.map((f) => f.ref), ["la-1", "de-1", "de-2", "le-1", "arc-1"]);
  assert.equal(de[0]!.level, "story");
  assert.equal(de[1]!.level, "scene");
  assert.equal(le[0]!.level, "line");
  assert.equal(le[0]!.locator, "CHAPTER TWELVE");
  assert.equal(la[0]!.title, "The middle loses momentum.");
});

test("parses rulings, drops unknown refs, and surfaces unplaced story and scene findings", () => {
  const raw = JSON.stringify({
    summary: "The book needs its middle fixed — first.",
    priorities: [
      { title: "Fix the middle", level: "story", why: "Two experts agree.", owner: "Developmental Editor", author_action: "Decide which chapters merge.", refs: ["de-1", "la-1", "zz-9"] },
      { title: "Ghost", level: "story", refs: ["nope-1"] },
    ],
    conflicts: [],
    set_aside: [{ ref: "arc-1", action: "reroute", reason: "Bible entry is wrong, not the book." }],
    hold_line_refs: [{ ref: "le-1", reason: "Chapter twelve may merge." }],
  });
  const report = parseEicReport(raw, all)!;
  assert.equal(report.priorities.length, 1);
  assert.deepEqual(report.priorities[0]!.refs, ["de-1", "la-1"]);
  assert.doesNotMatch(report.summary, /[–—]/);
  assert.equal(report.set_aside[0]!.action, "reroute");
  assert.deepEqual(report.hold_line_refs.map((h) => h.ref), ["le-1"]);
  assert.deepEqual(report.unplaced_refs, ["de-2"]);
});

test("returns null when there is no usable JSON", () => {
  assert.equal(parseEicReport("no", all), null);
});

test("prompt sends story findings in full and line findings as titles", () => {
  const prompt = buildEicReportUserPrompt({ title: "Book", intentLabel: "General review", authorNote: "", bibleSummary: null, findings: all });
  assert.match(prompt, /\[de-1\] Developmental Editor, story, HIGH/);
  assert.match(prompt, /Finding: Chapters 12 to 16 repeat\./);
  assert.match(prompt, /\[le-1\] Line Editor, CHAPTER TWELVE: Tag clutter/);
  assert.doesNotMatch(EIC_REPORT_SYSTEM, /[–—]/);
});

test("memo keeps the experts' options verbatim and groups line work by chapter", () => {
  const report = parseEicReport(
    JSON.stringify({ summary: "S.", priorities: [{ title: "Fix the middle", level: "story", refs: ["de-1"] }] }),
    all,
  )!;
  const md = eicReportMarkdown({ title: "Book", intentLabel: "General review", date: "2026-12-11", report, findings: all });
  assert.match(md, /Option A: Merge 13 and 14\./);
  assert.match(md, /CHAPTER TWELVE: 1 proposed fixes/);
  assert.equal(groupLineFindings(all).length, 1);
});
