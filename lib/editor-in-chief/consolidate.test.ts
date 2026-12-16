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

// Report accuracy (12/15/26 Price of Redemption EIC report review).
import {
  bibleDecisionLines,
  findingLine,
  flagsForManuscript,
  shortTitle,
} from "./consolidate.ts";

test("flagsForManuscript keeps only this book's flags and hand-entered ones", () => {
  const flags = [
    { name: "a", fields: {}, source_manuscript_id: "por" },
    { name: "b", fields: {}, source_manuscript_id: "nbfat" },
    { name: "c", fields: {}, source_manuscript_id: null },
    { name: "d", fields: {} },
  ];
  assert.deepEqual(flagsForManuscript(flags, "por").map((f) => f.name), ["a", "c", "d"]);
});

test("bible flags carry their first quoted passage as the excerpt", () => {
  const [f] = findingsFromBibleFlags([
    { name: "Clock", fields: { Detail: "x" }, evidence: [{ excerpt: "" }, { excerpt: "It was eighteen forty-two." }] },
  ]);
  assert.equal(f!.excerpt, "It was eighteen forty-two.");
});

test("shortTitle never cuts a word in half", () => {
  const long = "The Malibu climax resolves through the dirty cops conveniently massacring each other and Castellano being dropped at a hundred yards by a prone, bleeding Rafi.";
  const t = shortTitle(long, 90);
  assert.ok(t.endsWith("..."));
  assert.ok(long.startsWith(t.slice(0, -3)));
  assert.ok(!/\sh\.\.\.$/.test(t));
  assert.equal(shortTitle("Short."), "Short.");
});

test("findingLine prints a finding once, in full", () => {
  const [la] = findingsFromEditorialIssues([
    {
      text: "The Malibu climax resolves through the dirty cops conveniently massacring each other and Castellano being dropped at a hundred yards by a prone, bleeding Rafi, so James never earns a genuine, costly confrontation. Second sentence here.",
      area: "ending", severity: "HIGH", source_section: "Ending Assessment", owning_reviewer: null,
    },
  ]);
  const line = findingLine(la!);
  assert.equal((line.match(/The Malibu climax/g) ?? []).length, 1);
  assert.ok(line.includes("Second sentence here."));
});

test("findingLine shortens a run-on list of locations", () => {
  const [f] = findingsFromBibleFlags([{ name: "Photo", fields: { Where: "Chapter One, ".repeat(30), Detail: "Two photos." } }]);
  assert.ok(findingLine(f!).includes("several places"));
});

test("bibleDecisionLines turns ledger entries into settled lines", () => {
  const lines = bibleDecisionLines([{ name: "Epigraph stays Psalm 130:7", fields: { Date: "2026-11-30", Detail: "Author's choice." } }]);
  assert.equal(lines[0], "Settled by the author (2026-11-30): Epigraph stays Psalm 130:7. Author's choice.");
});

import { relevantDecisionLines } from "./consolidate.ts";

test("relevantDecisionLines picks the ledger entries that match the findings", () => {
  const entries = Array.from({ length: 100 }, (_, i) => ({ name: `Unrelated ruling ${i} about weather patterns`, fields: {} }));
  entries.push({ name: "Malibu climax: Rafi's hundred yard shot stays", fields: { Detail: "Castellano confrontation in the wine cellar is earned" } });
  const [f] = findingsFromEditorialIssues([
    { text: "The Malibu climax resolves through Rafi's shot, so James never earns a confrontation with Castellano.", area: null, severity: null, source_section: null, owning_reviewer: null },
  ]);
  const lines = relevantDecisionLines(entries, [f!], 5);
  assert.equal(lines.length, 1);
  assert.ok(lines[0]!.includes("Malibu climax"));
});
