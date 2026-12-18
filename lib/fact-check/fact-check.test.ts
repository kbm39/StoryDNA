import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsFromReviewJson } from "../editor-in-chief/consolidate.ts";
import { findingKey } from "../decisions/decisions.ts";
import type { AskBook, AskEntry } from "../story-bible/ask.ts";
import {
  addedTerms,
  applyFactChecks,
  buildCanonCheckPrompt,
  canonCorpus,
  checkSentence,
  findingsForCanonCheck,
  gatherEvidence,
  inventedNameChecks,
  inventedNames,
  mergeChecks,
  parseCanonChecks,
  quoteInEvidence,
} from "./fact-check.ts";

const TEXT = [
  "CHAPTER EIGHT",
  "Monique worked nights in the ER at Cedars. Betty Okonkwo ran the charge desk.",
  "Bruce had been a cop for twenty-five years before he met James.",
  "Slowly, the door opened and Patterson walked in.",
].join("\n\n");

const books: AskBook[] = [{ title: "Price of Redemption", order: 2, text: TEXT, chapters: [{ title: "CHAPTER EIGHT", start: 0, end: TEXT.length }] }];
const entries: AskEntry[] = [
  { kind: "character", name: "Bruce Masters", status: "confirmed", fields: { Summary: "LAPD detective, 25 years on the force. Married to Monique." } },
];

test("addedTerms finds names and numbers a fix adds, not ones already in the passage", () => {
  const t = addedTerms("Bruce had been a cop for years.", "Bruce had been a cop for thirty years before Brennan retired.");
  assert.deepEqual(t.map((x) => x.term).sort(), ["Brennan", "thirty"].sort());
  assert.deepEqual(addedTerms("anything", "[CUT]"), []);
  assert.deepEqual(addedTerms("anything", "Note: check the date."), []);
});

test("inventedNames flags names found nowhere, but not common words that open a sentence", () => {
  const corpus = canonCorpus(books, entries);
  const c = addedTerms("He walked in.", "Quietly, Brennan walked in with Patterson.");
  assert.deepEqual(inventedNames(c, corpus), ["Brennan"]);
  const c2 = addedTerms("He walked in.", "Slowly he walked in.");
  assert.deepEqual(inventedNames(c2, corpus), []);
});

const le = findingsFromReviewJson("line_editor", [
  {
    title: "Flat line",
    observation: "The sentence tells.",
    manuscript_evidence: [{ excerpt: "Monique worked nights in the ER at Cedars." }],
    suggested_alternatives: ["Monique worked nights in the ER at St. Joseph's under Brennan.", "Monique worked the night shift at Cedars.", "[CUT]"],
  },
  { title: "Rhythm", observation: "Too long.", manuscript_evidence: [{ excerpt: "Slowly, the door opened." }], suggested_alternatives: ["The door opened."] },
]);
const de = findingsFromReviewJson("developmental_editor", [
  { title: "Bruce is new to the job", observation: "Bruce acts like a rookie; give him more experience.", issue_type: "character" },
]);

test("inventedNameChecks flags only the option that invents a name, keyed for the finding card", () => {
  const checks = inventedNameChecks(le, books, entries);
  assert.equal(checks.length, 1);
  assert.equal(checks[0]!.option_index, 0);
  assert.equal(checks[0]!.verdict, "not_in_books");
  assert.match(checks[0]!.why, /Option A names/);
  assert.match(checks[0]!.why, /Brennan/);
  assert.equal(checks[0]!.finding_key, findingKey("line_editor", "Flat line", "Monique worked nights in the ER at Cedars."));
});

test("findingsForCanonCheck skips line notes that add no facts", () => {
  const picked = findingsForCanonCheck([...le, ...de], entries).map((x) => x.finding.title);
  assert.ok(picked.includes("Flat line"));
  assert.ok(picked.includes("Bruce is new to the job"));
  assert.ok(!picked.includes("Rhythm"));
});

test("gatherEvidence includes bible entries and book passages", () => {
  const ev = gatherEvidence(books, entries, ["Bruce"]);
  assert.ok(ev.some((e) => e.label.startsWith("Story bible (unverified): Bruce Masters")));
  assert.ok(ev.some((e) => e.label === "Price of Redemption, CHAPTER EIGHT" && /twenty-five years/.test(e.text)));
  const prompt = buildCanonCheckPrompt({ title: "Price of Redemption", findings: [{ finding: de[0]! }], evidence: ev });
  assert.match(prompt, /\[E1\]/);
  assert.match(prompt, /Bruce is new to the job/);
});

test("parseCanonChecks keeps only checks whose quote is in the evidence", () => {
  const items = [{ finding: de[0]! }, { finding: le[0]! }];
  const ev = gatherEvidence(books, entries, ["Bruce", "Monique"]);
  const raw = JSON.stringify({
    checks: [
      { ref: de[0]!.ref, target: "finding", verdict: "contradicted", quote: "Bruce had been a cop for twenty-five years", source: "x", why: "He is a veteran — not a rookie." },
      { ref: le[0]!.ref, target: "option", option: "A", verdict: "contradicted", quote: "Monique worked nights in the ER at Cedars.", source: "x", why: "She works at Cedars." },
      { ref: le[0]!.ref, target: "option", option: "B", verdict: "contradicted", quote: "Monique was a surgeon in Boston.", source: "x", why: "made up" },
      { ref: "zz-1", target: "finding", verdict: "contradicted", quote: "Bruce had been a cop for twenty-five years", why: "unknown" },
    ],
  });
  const checks = parseCanonChecks(raw, items, ev);
  assert.equal(checks.length, 2);
  assert.equal(checks[0]!.source, "Price of Redemption, CHAPTER EIGHT");
  assert.doesNotMatch(checks[0]!.why, /[—–]/);
  assert.equal(checks[1]!.option_index, 0);
  assert.ok(quoteInEvidence("bruce had been a COP for twenty-five years", ev));
});

test("applyFactChecks sets aside contradicted claims and annotates the rest", () => {
  const checks = mergeChecks([
    ...inventedNameChecks(le, books, entries),
    {
      finding_key: "k",
      expert_key: "developmental_editor",
      ref: de[0]!.ref,
      target: "finding",
      option_index: null,
      verdict: "contradicted",
      quote: "Bruce had been a cop for twenty-five years",
      source: "Price of Redemption, CHAPTER EIGHT",
      why: "He is a veteran.",
    },
  ]);
  const { kept, setAside } = applyFactChecks([...le, ...de], checks);
  assert.deepEqual(setAside.map((s) => s.ref), [de[0]!.ref]);
  assert.match(setAside[0]!.reason, /conflicts with your books/);
  assert.match(kept.find((f) => f.title === "Flat line")!.observation, /\[Fact check: Option A names "St. Joseph", "Brennan"/);
  assert.equal(kept.find((f) => f.title === "Rhythm")!.observation, "Too long.");
  assert.doesNotMatch(checkSentence(checks[0]!), /[—–]/);
});

test("addedTerms ignores contractions and number words posing as names", () => {
  const t = addedTerms("He nodded.", "\"I'd go,\" he said. Twelve men. You're late.");
  assert.deepEqual(t.filter((x) => x.kind === "name").map((x) => x.term), []);
  assert.ok(t.some((x) => x.kind === "number" && x.term === "Twelve"));
});

test("an unverified bible entry can never be the proof that a fix is wrong", () => {
  const unverified: AskEntry[] = [{ kind: "character", name: "Bruce Masters", status: "confirmed", fields: { Summary: "Rookie detective, 2 years on the force." } }];
  const ev = gatherEvidence(books, unverified, ["Bruce"]);
  assert.ok(ev.some((e) => e.label === "Story bible (unverified): Bruce Masters"));
  const raw = JSON.stringify({
    checks: [{ ref: de[0]!.ref, target: "finding", verdict: "contradicted", quote: "Rookie detective, 2 years on the force.", source: "x", why: "Bible says rookie." }],
  });
  assert.equal(parseCanonChecks(raw, [{ finding: de[0]! }], ev).length, 0);
  const verified = gatherEvidence(books, [{ ...unverified[0]!, verified: true }], ["Bruce"]);
  assert.ok(verified.some((e) => e.label === "Story bible (checked against the books): Bruce Masters"));
});
