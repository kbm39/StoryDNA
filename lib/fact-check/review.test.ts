import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsFromReviewJson } from "../editor-in-chief/consolidate.ts";
import type { AskBook, AskEntry } from "../story-bible/ask.ts";
import { gatherEvidence, inventedNameChecks, type FactCheck } from "./fact-check.ts";
import {
  buildFactAskPrompt,
  buildProposePrompt,
  corpusFor,
  defaultProposal,
  itemKey,
  needsModelProposal,
  parseFactAsk,
  parseProposals,
  reviewItems,
  sortForReview,
} from "./review.ts";

const TEXT = [
  "CHAPTER EIGHT",
  "Monique worked nights in the ER at Cedars. Betty Okonkwo ran the charge desk.",
  "Bruce had been a cop for twenty-five years before he met James.",
].join("\n\n");
const books: AskBook[] = [{ title: "Price of Redemption", order: 2, text: TEXT, chapters: [{ title: "CHAPTER EIGHT", start: 0, end: TEXT.length }] }];
const entries: AskEntry[] = [];
const corpus = corpusFor(books, entries);

const le = findingsFromReviewJson("line_editor", [
  {
    finding_id: "le-007",
    title: "Flat line",
    observation: "The sentence tells.",
    manuscript_evidence: [{ excerpt: "Monique worked nights in the ER at Cedars.", locator: "Chapter 8" }],
    suggested_alternatives: ["Monique worked nights in the ER at St. Joseph's under Brennan.", "Monique worked the night shift at Cedars."],
  },
]);
const de = findingsFromReviewJson("developmental_editor", [
  { title: "Bruce is new to the job", observation: "Bruce acts like a rookie.", issue_type: "character" },
]);

const deCheck: FactCheck = {
  finding_key: "dk",
  expert_key: "developmental_editor",
  ref: de[0]!.ref,
  target: "finding",
  option_index: null,
  verdict: "contradicted",
  quote: "Bruce had been a cop for twenty-five years",
  source: "Price of Redemption, CHAPTER EIGHT",
  why: "He is a veteran.",
};

test("findingsFromReviewJson keeps the expert's finding id", () => {
  assert.equal(le[0]!.finding_id, "le-007");
  assert.equal(de[0]!.finding_id, null);
});

test("reviewItems carries the finding, the option checked and a default proposal that invents nothing", () => {
  const checks = [...inventedNameChecks(le, books, entries), deCheck];
  const items = reviewItems(checks, [...le, ...de]);
  const opt = items.find((i) => i.target === "option")!;
  assert.equal(opt.item_key, itemKey(checks[0]!));
  assert.equal(opt.option_text, le[0]!.alternatives[0]);
  assert.equal(opt.excerpt, "Monique worked nights in the ER at Cedars.");
  assert.equal(opt.finding_id, "le-007");
  assert.equal(opt.proposal.action, "avoid_option");
  assert.match(opt.proposal.summary, /Do not use option A as written\. Choose option B instead/);
  assert.equal(opt.proposal.text, null);
  const fin = items.find((i) => i.target === "finding")!;
  assert.equal(fin.proposal.action, "set_aside");
  assert.ok(needsModelProposal(opt));
  assert.ok(!needsModelProposal(fin));
});

test("defaultProposal keeps a partly answered finding open", () => {
  assert.equal(defaultProposal({ ...deCheck, verdict: "partly" }, de[0]).action, "keep_finding");
});

test("sortForReview puts conflicts first, then invented names, then partial answers", () => {
  const sorted = sortForReview([
    { verdict: "partly" as const, locator: "Chapter 2", finding_title: "a" },
    { verdict: "not_in_books" as const, locator: "Chapter 9", finding_title: "b" },
    { verdict: "contradicted" as const, locator: "Chapter 10", finding_title: "c" },
    { verdict: "contradicted" as const, locator: "Chapter 3", finding_title: "d" },
  ]);
  assert.deepEqual(sorted.map((s) => s.finding_title), ["d", "c", "b", "a"]);
});

test("parseProposals drops wording that invents a name, strips dashes, and set_aside only on a contradicted finding", () => {
  const items = reviewItems([...inventedNameChecks(le, books, entries), { ...deCheck, verdict: "partly" }], [...le, ...de]);
  const opt = items.find((i) => i.target === "option")!;
  const fin = items.find((i) => i.target === "finding")!;
  const good = JSON.stringify({
    proposals: [
      { key: opt.item_key, action: "use_text", text: "Monique worked nights in the ER at Cedars — with Betty Okonkwo.", summary: "She works at Cedars — not St. Joseph's." },
      { key: fin.item_key, action: "set_aside", summary: "Drop it." },
    ],
  });
  const parsed = parseProposals(good, items, corpus);
  assert.equal(parsed.get(opt.item_key)!.action, "use_text");
  assert.doesNotMatch(parsed.get(opt.item_key)!.text!, /[—–]/);
  assert.doesNotMatch(parsed.get(opt.item_key)!.summary, /[—–]/);
  assert.equal(parsed.has(fin.item_key), false, "a partly answered finding cannot be set aside");

  const bad = JSON.stringify({
    proposals: [{ key: opt.item_key, action: "use_text", text: "Monique worked nights at Cedars under Dr. Hargreave.", summary: "Fixed." }],
  });
  assert.equal(parseProposals(bad, items, corpus).size, 0);
  assert.equal(parseProposals("not json", items, corpus).size, 0);
});

test("buildProposePrompt shows the passage, the option and the problem", () => {
  const items = reviewItems(inventedNameChecks(le, books, entries), le);
  const prompt = buildProposePrompt({ title: "Price of Redemption", items, evidence: gatherEvidence(books, entries, ["Monique"]) });
  assert.match(prompt, /As written: Monique worked nights/);
  assert.match(prompt, /Proposed fix A: Monique worked nights in the ER at St\. Joseph's/);
  assert.match(prompt, /Problem found: Option A names/);
});

test("parseFactAsk keeps only quotes found in the books and drops a revision that invents a name", () => {
  const items = reviewItems(inventedNameChecks(le, books, entries), le);
  const ev = gatherEvidence(books, entries, ["Monique", "Betty"]);
  const raw = JSON.stringify({
    answer: "She works at Cedars — the book says so twice.",
    quotes: [
      { quote: "Monique worked nights in the ER at Cedars.", source: "x" },
      { quote: "Monique transferred to St. Joseph's in 2019.", source: "x" },
    ],
    revised: "Monique worked nights in the ER at Cedars, beside Betty Okonkwo.",
  });
  const a = parseFactAsk(raw, ev, items[0]!, corpus)!;
  assert.doesNotMatch(a.answer, /[—–]/);
  assert.equal(a.quotes.length, 1);
  assert.equal(a.quotes[0]!.source, "Price of Redemption, CHAPTER EIGHT");
  assert.equal(a.unproven, 1);
  assert.match(a.revised!, /Betty Okonkwo/);
  assert.equal(a.droppedRevision, false);

  const b = parseFactAsk(JSON.stringify({ answer: "Try this.", quotes: [], revised: "Monique worked nights under Dr. Hargreave." }), ev, items[0]!, corpus)!;
  assert.equal(b.revised, null);
  assert.equal(b.droppedRevision, true);
  assert.equal(parseFactAsk("{}", ev, items[0]!, corpus), null);

  const prompt = buildFactAskPrompt({ title: "Price of Redemption", item: items[0]!, evidence: ev, history: [{ role: "author", text: "Is she at Cedars?" }], question: "Where else?" });
  assert.match(prompt, /AUTHOR'S QUESTION: Where else\?/);
  assert.match(prompt, /Author: Is she at Cedars\?/);
});

test("a passage too long to show whole is never rewritten", () => {
  const long = findingsFromReviewJson("line_editor", [
    {
      title: "Long passage",
      observation: "Too much.",
      manuscript_evidence: [{ excerpt: "Monique worked nights in the ER at Cedars. ".repeat(100) }],
      suggested_alternatives: ["Monique worked nights in the ER at St. Joseph's under Brennan."],
    },
  ]);
  const items = reviewItems(inventedNameChecks(long, books, entries), long);
  assert.equal(items.length, 1);
  assert.equal(needsModelProposal(items[0]!), false);
  const raw = JSON.stringify({ proposals: [{ key: items[0]!.item_key, action: "use_text", text: "Monique worked nights at Cedars.", summary: "Shorter." }] });
  assert.equal(parseProposals(raw, items, corpus).size, 0);
  const ask = parseFactAsk(JSON.stringify({ answer: "Here.", quotes: [], revised: "Monique worked nights at Cedars." }), [], items[0]!, corpus)!;
  assert.equal(ask.revised, null);
});
