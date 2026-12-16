import { test } from "node:test";
import assert from "node:assert/strict";
import { describeScope, filterFindingsToScope, normalizeScope, scopeSample, scopeText } from "./chapter-scope.ts";

const text = "CHAPTER ONE\nAnna left at dawn.\nCHAPTER TWO\nThe truck would not start.\nCHAPTER THREE\nBen waited by the gate.";
const spans = [
  { index: 0, title: "CHAPTER ONE", start: 0, end: 31 },
  { index: 1, title: "CHAPTER TWO", start: 31, end: 70 },
  { index: 2, title: "CHAPTER THREE", start: 70, end: text.length },
];

test("normalizeScope drops unknown chapters, sorts, and treats all or none as the whole book", () => {
  assert.deepEqual(normalizeScope([2, 1, 1, 9], spans), { chapter_indices: [1, 2], chapter_titles: ["CHAPTER TWO", "CHAPTER THREE"] });
  assert.equal(normalizeScope([], spans), null);
  assert.equal(normalizeScope(null, spans), null);
  assert.equal(normalizeScope([0, 1, 2], spans), null);
});

test("scopeText joins only the chosen chapters", () => {
  const scope = normalizeScope([1], spans)!;
  const t = scopeText(text, spans, scope);
  assert.match(t, /truck would not start/);
  assert.doesNotMatch(t, /Anna left/);
});

test("filterFindingsToScope keeps quoted passages in scope and book-wide story notes", () => {
  const scoped = scopeText(text, spans, normalizeScope([1], spans)!);
  const findings = [
    { ref: "a", level: "line", excerpt: "The truck would not start." },
    { ref: "b", level: "line", excerpt: "Anna left at dawn." },
    { ref: "c", level: "story", excerpt: null },
    { ref: "d", level: "line", excerpt: null },
    { ref: "e", level: "story", excerpt: "Ben waited by the gate." },
  ];
  assert.deepEqual(filterFindingsToScope(findings, scoped).map((f) => f.ref), ["a", "c"]);
});

test("scopeSample keeps the opening of every chosen chapter when long", () => {
  const long = "x".repeat(5000);
  const t = `A${long}B${long}`;
  const s2 = [
    { index: 0, title: "ONE", start: 0, end: 5001 },
    { index: 1, title: "TWO", start: 5001, end: t.length },
  ];
  const out = scopeSample(t, s2, { chapter_indices: [0, 1], chapter_titles: ["ONE", "TWO"] }, 2000);
  assert.ok(out.startsWith("A"));
  assert.ok(out.includes("B"));
});

test("describeScope reads naturally", () => {
  assert.equal(describeScope({ chapter_indices: [1, 2], chapter_titles: ["CHAPTER TEN", "CHAPTER ELEVEN"] }), "Chapter Ten, Chapter Eleven");
});
