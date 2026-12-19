import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsFromReviewJson } from "../editor-in-chief/consolidate.ts";
import type { AskBook, AskEntry } from "../story-bible/ask.ts";
import { gatherEvidence, inventedNameChecks, type FactCheck } from "./fact-check.ts";
import {
  buildFactAskPrompt,
  buildProposePrompt,
  corpusFor,
  MIN_PROPOSALS,
  buildMoreEditsPrompt,
  defaultProposals,
  mergeProposals,
  needsMoreEdits,
  pickRecommended,
  substantiveCount,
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
  assert.ok(opt.proposals.length >= MIN_PROPOSALS);
  assert.equal(opt.recommended, 0);
  assert.equal(opt.proposals[0]!.action, "use_option");
  assert.equal(opt.proposals[0]!.option_index, 1);
  assert.equal(opt.proposals[0]!.text, "Monique worked the night shift at Cedars.");
  assert.deepEqual(opt.proposals.slice(1).map((p) => p.action), ["keep_as_written", "revise_by_hand"]);
  assert.ok(opt.proposals.every((p) => p.action === "use_option" || p.text === null), "defaults invent no wording");
  const fin = items.find((i) => i.target === "finding")!;
  assert.equal(fin.proposals[fin.recommended]!.action, "set_aside");
  assert.ok(fin.proposals.length >= MIN_PROPOSALS);
  assert.ok(needsModelProposal(opt));
  assert.ok(!needsModelProposal(fin));
});

test("defaultProposals gives at least three choices in every case, best first", () => {
  const partly = defaultProposals({ ...deCheck, verdict: "partly" }, de[0]);
  assert.equal(partly[0]!.action, "keep_finding");
  assert.ok(partly.length >= MIN_PROPOSALS);
  const lone = findingsFromReviewJson("line_editor", [
    { title: "One option", observation: "x", manuscript_evidence: [{ excerpt: "He left." }], suggested_alternatives: ["Brennan left."] },
  ]);
  const only = defaultProposals({ ...deCheck, ref: lone[0]!.ref, target: "option", option_index: 0, verdict: "not_in_books" }, lone[0]);
  assert.deepEqual(only.map((p) => p.action), ["keep_as_written", "revise_by_hand", "set_aside"]);
});

test("mergeProposals fills to three without repeats and always recommends a concrete edit", () => {
  const a = { action: "use_text" as const, text: "One.", summary: "a" };
  const b = { action: "keep_as_written" as const, text: null, summary: "b" };
  const merged = mergeProposals([a, b], 1, [b, { action: "revise_by_hand", text: null, summary: "c" }]);
  assert.deepEqual(merged.proposals.map((p) => p.summary), ["a", "b", "c"]);
  assert.equal(merged.recommended, 0, "keep as written cannot be recommended while an edit exists");
  const noEdits = mergeProposals([{ action: "revise_by_hand", text: null, summary: "x" }, b], 0, []);
  assert.equal(noEdits.proposals[noEdits.recommended]!.action, "keep_as_written", "revise it yourself is never recommended");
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

test("parseProposals keeps three or more choices, drops invented wording and bad options, and never recommends an unproven set aside", () => {
  const items = reviewItems([...inventedNameChecks(le, books, entries), { ...deCheck, verdict: "partly" }], [...le, ...de]);
  const opt = items.find((i) => i.target === "option")!;
  const raw = JSON.stringify({
    items: [
      {
        key: opt.item_key,
        recommended: 1,
        proposals: [
          { action: "use_text", text: "Monique worked nights at Cedars under Dr. Hargreave.", summary: "Invents a doctor." },
          { action: "use_text", text: "Monique worked nights in the ER at Cedars — with Betty Okonkwo.", summary: "She works at Cedars — not St. Joseph's." },
          { action: "use_option", option: "B", summary: "Option B is accurate." },
          { action: "use_option", option: "A", summary: "The checked option itself, not allowed." },
          { action: "use_option", option: "F", summary: "No such option." },
        ],
      },
    ],
  });
  const parsed = parseProposals(raw, items, corpus).get(opt.item_key)!;
  assert.ok(parsed.proposals.length >= MIN_PROPOSALS);
  assert.equal(parsed.proposals[0]!.action, "use_text");
  assert.doesNotMatch(parsed.proposals[0]!.text!, /[—–]/);
  assert.doesNotMatch(parsed.proposals[0]!.summary, /[—–]/);
  assert.equal(parsed.recommended, 0, "the recommendation follows its proposal when an earlier one is dropped");
  assert.equal(parsed.proposals[1]!.action, "use_option");
  assert.equal(parsed.proposals[1]!.text, "Monique worked the night shift at Cedars.");
  assert.ok(!parsed.proposals.some((p) => /Hargreave/.test(p.text ?? "")));

  const later = JSON.stringify({
    items: [
      {
        key: opt.item_key,
        recommended: 3,
        proposals: [
          { action: "use_option", option: "F", summary: "Dropped." },
          { action: "keep_as_written", summary: "Kept, not recommended." },
          { action: "use_option", option: "A", summary: "Dropped." },
          { action: "revise_by_hand", summary: "Recommended." },
        ],
      },
    ],
  });
  const p3 = parseProposals(later, items, corpus).get(opt.item_key)!;
  assert.equal(p3.proposals[p3.recommended]!.action, "use_option", "a concrete edit is recommended over revise it yourself");
  assert.ok(!p3.proposals.some((p, n) => n === p3.recommended && p.action === "revise_by_hand"));

  const fin = items.find((i) => i.target === "finding")!;
  const aside = JSON.stringify({
    items: [{ key: fin.item_key, recommended: 0, proposals: [{ action: "set_aside", summary: "Drop it." }, { action: "keep_finding", summary: "Keep it." }] }],
  });
  const p2 = parseProposals(aside, items, corpus).get(fin.item_key)!;
  assert.equal(p2.proposals[p2.recommended]!.action, "keep_finding");
  assert.ok(p2.proposals.some((p) => p.action === "set_aside"), "still offered, just not recommended");
  assert.equal(parseProposals("not json", items, corpus).size, 0);
});

test("buildProposePrompt shows the passage, the option and the problem", () => {
  const items = reviewItems(inventedNameChecks(le, books, entries), le);
  const prompt = buildProposePrompt({ title: "Price of Redemption", items, evidence: gatherEvidence(books, entries, ["Monique"]) });
  assert.match(prompt, /As written: Monique worked nights/);
  assert.match(prompt, /Proposed fix A \(the one checked\): Monique worked nights in the ER at St\. Joseph's/);
  assert.match(prompt, /Expert's option B: Monique worked the night shift at Cedars\./);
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

test("a long passage is edited span by span, never rewritten whole, and a passage too long to show is never sent", () => {
  const mk = (n: number) =>
    findingsFromReviewJson("line_editor", [
      {
        title: "Long passage",
        observation: "Too much.",
        manuscript_evidence: [{ excerpt: "Monique worked nights in the ER at Cedars. ".repeat(n) }],
        suggested_alternatives: ["Monique worked nights in the ER at St. Joseph's under Brennan."],
      },
    ]);
  const long = mk(100);
  const items = reviewItems(inventedNameChecks(long, books, entries), long);
  assert.equal(items.length, 1);
  assert.equal(needsModelProposal(items[0]!), true);
  const whole = JSON.stringify({ items: [{ key: items[0]!.item_key, proposals: [{ action: "use_text", text: "Monique worked nights at Cedars.", summary: "Shorter." }] }] });
  const w = parseProposals(whole, items, corpus).get(items[0]!.item_key);
  assert.ok(!w || !w.proposals.some((p) => p.action === "use_text"), "no whole-passage rewrite of a long passage");
  const span = JSON.stringify({
    items: [
      {
        key: items[0]!.item_key,
        recommended: 0,
        proposals: [
          { action: "use_text", replace: "Monique worked nights in the ER at Cedars.", text: "Monique worked the night shift in the Cedars ER.", summary: "Tighter." },
          { action: "use_text", replace: "not in the passage at all", text: "x", summary: "Bad span." },
        ],
      },
    ],
  });
  const sp = parseProposals(span, items, corpus).get(items[0]!.item_key)!;
  const edits = sp.proposals.filter((p) => p.action === "use_text");
  assert.equal(edits.length, 1);
  assert.equal(edits[0]!.target, "Monique worked nights in the ER at Cedars.");
  assert.equal(sp.recommended, sp.proposals.indexOf(edits[0]!));
  const ask = parseFactAsk(JSON.stringify({ answer: "Here.", quotes: [], revised: "Monique worked nights at Cedars." }), [], items[0]!, corpus)!;
  assert.equal(ask.revised, null);

  const huge = mk(400);
  assert.equal(needsModelProposal(reviewItems(inventedNameChecks(huge, books, entries), huge)[0]!), false);
});

test("a second pass adds edits and keeps the recommendation on an edit", () => {
  const items = reviewItems(inventedNameChecks(le, books, entries), le);
  const it = { ...items[0]!, proposals: [{ action: "keep_as_written" as const, text: null, summary: "k" }, { action: "revise_by_hand" as const, text: null, summary: "r" }], recommended: 0 };
  assert.equal(substantiveCount(it), 0);
  assert.ok(needsMoreEdits(it));
  const raw = JSON.stringify({
    items: [
      {
        key: it.item_key,
        proposals: [
          { action: "use_text", text: "Monique worked the night shift at Cedars.", summary: "One." },
          { action: "use_text", text: "Monique took nights in the Cedars ER.", summary: "Two." },
        ],
      },
    ],
  });
  const got = parseProposals(raw, [it], corpus, "more").get(it.item_key)!;
  assert.equal(got.proposals.filter((p) => p.action === "use_text").length, 2);
  assert.equal(got.proposals[got.recommended]!.action, "use_text");
  assert.ok(got.proposals.length <= 5);
  assert.match(buildMoreEditsPrompt({ title: "PoR", items: [it], evidence: [] }), /already has 0 edits/);
  assert.equal(pickRecommended([{ action: "revise_by_hand", text: null, summary: "r" }], 0), 0, "with nothing else, there is nothing to move to");
});

