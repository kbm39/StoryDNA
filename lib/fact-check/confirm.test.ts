import assert from "node:assert/strict";
import { test } from "node:test";
import type { AskBook } from "../story-bible/ask.ts";
import { ledgerEntryForDecision } from "../decisions/ledger-entry.ts";
import { ACCEPTED_CATEGORY, independentDecisions } from "../story-check/own-decisions.ts";
import { paragraphOf, relatedParagraphs } from "../story-check/related.ts";
import { STORY_CHECK_SYSTEM, buildStoryCheckPrompt } from "../story-check/story-check.ts";
import { applyConfirmation, buildConfirmPrompt, confirmContext, holdRecommendation, needsConfirming, parseConfirmations, wideContext } from "./confirm.ts";
import { quoteHash } from "./ledger.ts";
import { buildProposePrompt, corpusFor, lineReview, mergeProposals, parseProposals } from "./review.ts";

/*
 * The four-edit test. On December 23, 2026 the fact check changed four lines of
 * a finished novel. One change was right, one saw a real problem and fixed it
 * badly, and two "corrected" lines that were already right. These invented
 * passages carry the same four faults, so no manuscript text is kept here:
 *   photo:  the proof was a line about another boy, and a later chapter repeats the fact
 *   age:    the proof was a birth in the earlier book, but a different baby's
 *   child:  a real slip, best mended with one word
 *   count:  a plain wrong number
 */
const PARAS = [
  "“You sleep ten steps from his room,” the caller said. “Bring me the Harlan child. Bring me Petey.”",
  "Owen was in the farmhouse hallway, arms folded, watching everyone.",
  "She opened the message. A picture of Owen asleep at his aunt’s cottage in Marrow Bay, a red dot on his forehead.",
  "Petey Harlan was five and still carried the stuffed bear.",
  "Later she looked again. Owen asleep in his bed in Marrow Bay, the red dot over his forehead. A promise.",
  "Dale stood inside his father’s arm, seventeen and too old for it and needing it anyway.",
  "The baby, June Harlan, was four months old.",
  "He thought of Rosa. The child they talked about having. Growing old together.",
  "He thought of little Inez, asleep in her own bed at home. He would not see her grow up.",
  "“All four are safe,” the agent said. “They are getting care.”",
  "The paper ran it for a week. Thirty arrests, five victims rescued.",
];
const DRAFT = PARAS.join("\n\n");
const FIRST = [
  "Two winters later Lena was back in the same ward. This time it was a boy, and they named him Petey.",
  "Dale, the partner’s son, was twelve years old and had been in the waiting room for two hours.",
].join("\n\n");
const books: AskBook[] = [
  { title: "Second Book", order: 2, text: DRAFT, chapters: [] },
  { title: "First Book", order: 1, text: FIRST, chapters: [] },
];
const others = books.slice(1);
const flag = (subject: string, attribute: string, quote: string, other_quote: string, other_source: string, why: string) =>
  lineReview({ subject, attribute, quote, locator: null, other_quote, other_source, why }, quoteHash).item;
const make = () => ({
  photo: flag("Owen", "place", "Owen asleep at his aunt’s cottage in Marrow Bay", "You sleep ten steps from his room", "Chapter 1", "Owen is at the farmhouse."),
  age: flag("Dale", "age", "seventeen and too old for it", "Dale, the partner’s son, was twelve years old", "First Book, Chapter 8", "June was just born, so Dale is twelve."),
  child: flag("Rosa", "family", "The child they talked about having.", "He thought of little Inez, asleep in her own bed at home.", "Chapter 1", "They already have a daughter."),
  count: flag("the raid", "event", "Thirty arrests, five victims rescued", "All four are safe", "Chapter 1", "Four, not five."),
});

test("each flag is judged from both passages in place, with every line that shares its words", () => {
  const it = make();
  const photo = confirmContext(it.photo, PARAS, others);
  assert.match(photo, /\[1\].*Bring me Petey/, "the line that shows whose room it is");
  assert.match(photo, /OTHER PARAGRAPHS[\s\S]*\[5\] Later she looked again\. Owen asleep in his bed in Marrow Bay/, "the later chapter that says the same");
  const age = confirmContext(it.age, PARAS, others);
  assert.match(age, /from First Book:[\s\S]*they named him Petey/, "far enough back to see which baby");
  const p = buildConfirmPrompt({ title: "Second Book", items: Object.values(it), paras: PARAS, otherBooks: others });
  for (const x of Object.values(it)) assert.ok(p.includes(`[${x.item_key}]`));
});

const reply = (it: ReturnType<typeof make>) =>
  JSON.stringify({
    items: [
      {
        key: it.photo.item_key,
        line_proof: "A picture of Owen asleep at his aunt’s cottage",
        other_proof: "Bring me Petey.",
        verdict: "no_conflict",
        why: "The room is Petey's, not Owen's — the caller names him.",
        elsewhere: [{ quote: "Owen asleep in his bed in Marrow Bay", agrees_with_line: true }, { quote: "words that are nowhere", agrees_with_line: true }],
      },
      { key: it.age.item_key, line_proof: "Dale stood inside his father’s arm", other_proof: "they named him Petey", verdict: "no_conflict", why: "That birth is Petey's, and he is five now.", elsewhere: [] },
      { key: it.child.item_key, line_proof: "He thought of Rosa.", other_proof: "He thought of little Inez", verdict: "conflict", why: "They have Inez, so this would be a second child.", elsewhere: [] },
      { key: it.count.item_key, line_proof: "Thirty arrests, five victims rescued", other_proof: "All four are safe", verdict: "conflict", why: "The agent counts four.", elsewhere: [] },
    ],
  });

test("the four edits: two lines are kept, one count is fixed, one slip gets one word", () => {
  const it = make();
  const all = Object.values(it);
  const got = parseConfirmations(reply(it), all, PARAS, others);
  for (const x of all) applyConfirmation(x, got.get(x.item_key));

  // The proposer still returns edits for every item and recommends one each time, as it did on the day.
  const edits = (key: string, a: string, b: string) => ({
    key,
    recommended: 0,
    proposals: [
      { action: "use_text", text: a, summary: "Recommended." },
      { action: "use_text", text: b, summary: "Another way." },
    ],
  });
  const raw = JSON.stringify({
    items: [
      edits(it.photo.item_key, "Owen asleep down the hall at the farmhouse", "Owen asleep in the farmhouse"),
      edits(it.age.item_key, "old enough to think he was too old for it", "sure he was too old for it"),
      edits(it.child.item_key, "The second child they talked about having.", "Another child, the one they talked about having."),
      edits(it.count.item_key, "Thirty arrests, four victims rescued", "Thirty arrests, all four victims rescued"),
    ],
  });
  const parsed = parseProposals(raw, all, corpusFor(books, []));
  for (const x of all) {
    const keep = x.proposals.find((p) => p.action === "keep_as_written");
    const p = parsed.get(x.item_key)!;
    x.proposals = p.proposals;
    x.recommended = p.recommended;
    holdRecommendation(x, keep);
  }
  const rec = (x: (typeof all)[number]) => x.proposals[x.recommended]!;
  assert.equal(rec(it.photo).action, "keep_as_written");
  assert.match(rec(it.photo).summary, /Your line is right\..*Petey.*paragraph 5\./);
  assert.doesNotMatch(rec(it.photo).summary, /[—–]/);
  assert.equal(rec(it.age).action, "keep_as_written");
  assert.equal(rec(it.child).text, "The second child they talked about having.");
  assert.equal(rec(it.count).text, "Thirty arrests, four victims rescued");
  assert.equal(it.photo.verdict, "partly", "no longer shown as a conflict");
  assert.equal(it.count.verdict, "contradicted");
  for (const x of all) assert.ok(x.proposals.filter((p) => p.action === "use_text").length >= 2, "edits are still offered");
});

test("a conflict without real proof for both sides, or with no answer at all, does not overrule the author", () => {
  const it = make();
  const raw = JSON.stringify({
    items: [{ key: it.photo.item_key, line_proof: "A picture of Owen asleep", other_proof: "his room means the room of Owen", verdict: "conflict", why: "Same boy.", elsewhere: [] }],
  });
  const got = parseConfirmations(raw, [it.photo, it.age], PARAS, others);
  assert.equal(got.get(it.photo.item_key)!.confirmation, "unproven");
  applyConfirmation(it.photo, got.get(it.photo.item_key));
  applyConfirmation(it.age, got.get(it.age.item_key));
  for (const x of [it.photo, it.age]) {
    assert.equal(x.confirmation, "unproven");
    assert.equal(x.proposals[x.recommended]!.action, "keep_as_written");
  }
  assert.equal(parseConfirmations("sorry", [it.photo], PARAS, others).size, 0);
});

test("a proven conflict keeps the house rule: the recommendation is a concrete edit", () => {
  const it = make().count;
  assert.ok(needsConfirming(it));
  applyConfirmation(it, { confirmation: "conflict", why: "Four.", mentions: [] });
  const m = mergeProposals([{ action: "keep_as_written", text: null, summary: "k" }, { action: "use_text", text: "x", summary: "e" }], 0, it.proposals);
  it.proposals = m.proposals;
  it.recommended = m.recommended;
  holdRecommendation(it, it.proposals.find((p) => p.action === "keep_as_written"));
  assert.equal(it.proposals[it.recommended]!.action, "use_text");
});

test("whoever writes the fix is told what the second reading found", () => {
  const it = make();
  applyConfirmation(it.photo, { confirmation: "no_conflict", why: "x", mentions: [{ paragraph: 5, quote: "Owen asleep in his bed in Marrow Bay", agrees: true }] });
  const p = buildProposePrompt({ title: "T", items: [it.photo], evidence: [] });
  assert.match(p, /the author's line is RIGHT/);
  assert.match(p, /\[5\] "Owen asleep in his bed in Marrow Bay" \(agrees with the line\)/);
});

test("a long stretch is found around a quote whatever its quote marks and spacing", () => {
  const text = `${"a ".repeat(50)}He said, “wait… now.”\n\nThen left. ${"b ".repeat(50)}`;
  assert.match(wideContext(text, `He said, "wait... now." Then`, 10)!, /^\[\.\.\.\].*He said, “wait… now\.”\n\nThen/s);
  assert.equal(wideContext(text, "never said"), null);
  assert.equal(paragraphOf(PARAS, "Bring me Petey."), 1);
});

test("the other mention of a fact is found by its uncommon words", () => {
  const hits = relatedParagraphs(PARAS, ["Owen asleep at his aunt’s cottage in Marrow Bay"], { skip: [3] });
  assert.equal(hits[0]!.paragraph, 5);
  assert.deepEqual(relatedParagraphs(PARAS, ["the and"]), []);
});

test("an edit still on the list cannot pass on the strength of its own acceptance", () => {
  const entry = ledgerEntryForDecision({
    bookTitle: "Second Book",
    versionLabel: null,
    expertKey: "fact_checker",
    findingKey: "q:1",
    findingTitle: "Owen: place does not match",
    excerpt: "Owen asleep at his aunt’s cottage in Marrow Bay",
    decision: "accepted_modified",
    chosenText: "Owen asleep down the hall",
    note: null,
    date: "2026-12-23",
  })!;
  assert.equal(entry.fields.Category, ACCEPTED_CATEGORY, "the ledger writer and this filter must agree");
  const own = { name: entry.name, detail: entry.fields.Detail!, category: entry.fields.Category!, anchor: entry.fields.Anchor! };
  const ruling = { name: "The photo is from Marrow Bay", detail: "Settled.", category: "Canon", anchor: "Owen asleep at his aunt’s cottage in Marrow Bay" };
  const elsewhere = { ...own, name: "Another passage", anchor: "The paper ran it for a week and then forgot" };
  const queued = [{ before_text: "Owen asleep at his aunt’s cottage in Marrow Bay" }];
  assert.deepEqual(independentDecisions([own, ruling, elsewhere], queued).map((d) => d.name), [ruling.name, elsewhere.name]);
  assert.equal(independentDecisions([own], []).length, 1, "once it is in the book, it counts");
  const long = { ...own, anchor: `${"Owen asleep at his aunt’s cottage in Marrow Bay ".repeat(8).trim()}...` };
  assert.equal(independentDecisions([long], [{ before_text: "Owen asleep at his aunt’s cottage in Marrow Bay ".repeat(12) }]).length, 0, "a shortened passage still matches");
});

test("the last check sees the later chapter an edit would contradict, and asks if the line was wrong at all", () => {
  const e = { id: "a", expert: "Fact checker", title: "Owen: place", before: "Owen asleep at his aunt’s cottage in Marrow Bay", after: "Owen asleep at the farmhouse" };
  const p = buildStoryCheckPrompt({ title: "T", paras: PARAS, batch: [e], all: [e], decisions: [] });
  assert.match(p, /ALSO IN THE BOOK:[\s\S]*\[5\] Later she looked again/);
  assert.match(STORY_CHECK_SYSTEM, /premise: Was the author's line wrong/);
  assert.match(STORY_CHECK_SYSTEM, /not a settled decision/);
});

test("a checked story bible entry can prove a conflict; an unverified one cannot", () => {
  const mk = (label: string) => flag("the raid", "event", "Thirty arrests, five victims rescued", "Four victims were rescued in the raid", label, "The bible says four.");
  const good = mk("Story bible (checked against the books): The raid");
  const weak = mk("Story bible (unverified): The raid");
  assert.match(confirmContext(good, PARAS, others), /already checked against the books/);
  for (const [it, want] of [[good, "conflict"], [weak, "unproven"]] as const) {
    const raw = JSON.stringify({ items: [{ key: it.item_key, line_proof: "Thirty arrests, five victims rescued", other_proof: "Four victims were rescued", verdict: "conflict", why: "Four.", elsewhere: [] }] });
    assert.equal(parseConfirmations(raw, [it], PARAS, others).get(it.item_key)!.confirmation, want);
  }
});
