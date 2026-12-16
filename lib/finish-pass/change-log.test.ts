import { test } from "node:test";
import assert from "node:assert/strict";
import { buildChangeLog, dashReport, nextRevisedName, pacificTimestamp, paragraphNumber, paragraphsOf } from "./change-log.ts";

test("version names continue the author's REVISED numbering", () => {
  assert.equal(nextRevisedName("Price_of_Redemption_REVISED-28", 5), "Price_of_Redemption_REVISED-29");
  assert.equal(nextRevisedName("The Student REVISED 16", 2), "The Student_REVISED-17");
  assert.equal(nextRevisedName("My Book (Galleywright v3)", 4), "My_Book_REVISED-4");
});

test("timestamp matches the house format", () => {
  assert.equal(pacificTimestamp(new Date("2026-12-16T06:45:00Z")), "Generated: December 15, 2026, 10:45 PM PT");
});

test("change log lists changes with paragraph numbers, no-change decisions, and checks", () => {
  const base = "First para.\n\nRafi found the shape, small and moving and getting smaller.\n\nLast.";
  const paras = paragraphsOf(base);
  const log = buildChangeLog({
    newName: "Price_of_Redemption_REVISED-29",
    baseName: "Price_of_Redemption_REVISED-28",
    generated: "Generated: December 15, 2026, 10:45 PM PT",
    applied: [
      { expert: "Medical Expert", findingTitle: "Shot at a moving target", chapter: "Ch 30", before: "small and moving and getting smaller.", after: "small and moving. At the edge of the light from the van, it stopped.", paragraph: paragraphNumber(paras, "small and moving and getting smaller.") },
      { expert: "Line Editor", findingTitle: null, chapter: null, before: "There's a difference.", after: "", paragraph: null },
    ],
    decidedNoChange: [{ expert: "Literary Agent", findingTitle: "Nobu scene gives the attack away", decision: "left as is", note: "Deliberate irony." }],
    checks: { paragraphsBefore: 3911, paragraphsAfter: 3904, wordsBefore: 10, wordsAfter: 9, dashCount: 0, dashSamples: [], failed: [] },
  });
  assert.ok(log.startsWith("Price of Redemption REVISED-29 change log\nGenerated: December 15, 2026, 10:45 PM PT\nBase: Price_of_Redemption_REVISED-28"));
  assert.ok(log.includes("(Medical Expert, Ch 30, ¶2)"));
  assert.ok(log.includes('cut "There\'s a difference."'));
  assert.ok(log.includes("Nobu scene gives the attack away (Literary Agent): left as is. Deliberate irony."));
  assert.ok(log.includes("Paragraph count 3911 to 3904."));
  assert.ok(log.includes("Zero em or en dashes."));
  assert.ok(!/[–—]/.test(log));
});

test("dash report counts and samples", () => {
  const r = dashReport("a — b and c–d");
  assert.equal(r.count, 2);
  assert.equal(r.samples.length, 2);
});
