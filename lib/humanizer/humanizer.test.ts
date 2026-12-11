import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HUMANIZER_SYSTEM,
  parseHumanizerFindings,
  settledDecisionsFromBible,
} from "./humanizer.ts";

const passage = `CHAPTER ONE
Cole stepped onto the dock. It wasn’t fear. It was something colder.
"Not now. Later," Ari said.`;

test("keeps a finding whose quote appears in the passage, with curly quotes", () => {
  const raw = JSON.stringify({
    findings: [
      {
        chapter: "CHAPTER ONE",
        pattern: "not X but Y",
        quote: "It wasn't fear. It was something colder.",
        why: "The contrast names a feeling nobody claimed.",
        rewrites: ["Cold settled in his chest.", "[CUT]"],
      },
    ],
  });
  const out = parseHumanizerFindings(raw, passage, "b1");
  assert.equal(out.length, 1);
  assert.equal(out[0]!.finding_id, "b1-1");
  assert.equal(out[0]!.manuscript_evidence[0]!.locator, "CHAPTER ONE");
  assert.deepEqual(out[0]!.suggested_alternatives, ["Cold settled in his chest.", "[CUT]"]);
});

test("drops quotes that are not in the passage, duplicates, and findings without rewrites", () => {
  const raw =
    "```json\n" +
    JSON.stringify({
      findings: [
        { quote: "He was invented by the model.", rewrites: ["x"] },
        { quote: "Cole stepped onto the dock.", rewrites: [] },
        { quote: "Cole stepped onto the dock.", rewrites: ["Cole stepped onto the dock."] },
        { quote: "Cole stepped onto the dock.", rewrites: ["Cole crossed to the dock."] },
        { quote: "Cole stepped onto the dock.", rewrites: ["Again."] },
      ],
    }) +
    "\n```";
  const out = parseHumanizerFindings(raw, passage, "b2");
  assert.equal(out.length, 1);
  assert.equal(out[0]!.suggested_alternatives[0], "Cole crossed to the dock.");
});

test("returns no findings for unparseable output", () => {
  assert.deepEqual(parseHumanizerFindings("sorry, no JSON", passage, "b3"), []);
});

test("settled decisions keep style rules and style decisions only", () => {
  const lines = settledDecisionsFromBible([
    { kind: "rule", name: "Farsi, never Persian", fields: { Category: "Style / Voice", Detail: "Use Farsi." } },
    { kind: "rule", name: "Rule 20", fields: { Category: "Canon", Detail: "Timeline." } },
    { kind: "decision", name: "Are dialogue fragments AI tells?", fields: { Detail: "No. Kept as voice." } },
    { kind: "decision", name: "How many guards?", fields: { Detail: "Six." } },
  ]);
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /Farsi/);
  assert.match(lines[1]!, /fragments/);
});

test("system prompt carries the house rule on dashes and contains no dashes itself", () => {
  assert.match(HUMANIZER_SYSTEM, /never uses em or en dashes/);
  assert.doesNotMatch(HUMANIZER_SYSTEM, /[–—]/);
});
