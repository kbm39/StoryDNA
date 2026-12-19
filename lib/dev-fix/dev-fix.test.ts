import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MIN_PLANS,
  ON_MY_OWN,
  buildDevChatPrompt,
  buildDevFixPrompt,
  chapterNumber,
  chaptersMentioned,
  houseStyle,
  parseDevChat,
  parseDevPlans,
  passagesFor,
  withOnMyOwn,
  type DevFinding,
} from "./dev-fix.ts";

const DRAFT = [
  "CHAPTER FOURTEEN",
  "James looked at the board. He was going to make the whole thing small enough to fit in his own pocket.",
  "CHAPTER FIFTEEN",
  "Bruce turned in the car. \"You are good at seeing the board. But you keep forgetting the pieces are people who love you back.\"",
  "James said nothing.",
].join("\n\n");
const CHAPTERS = (() => {
  const a = DRAFT.indexOf("CHAPTER FOURTEEN");
  const b = DRAFT.indexOf("CHAPTER FIFTEEN");
  return [
    { title: "CHAPTER FOURTEEN", start: a, end: b },
    { title: "CHAPTER FIFTEEN", start: b, end: DRAFT.length },
  ];
})();
const finding: DevFinding = {
  title: "The flaw is narrated rather than dramatized",
  observation: "By the time Bruce delivers the confrontation in the car (Chapter Fifteen) the reader already knows — twice.",
  recommendation: "Cut James's self-aware interior admissions.",
  excerpt: "He was going to make the whole thing small enough to fit in his own pocket.",
  locator: "Chapter Fourteen",
};
const corpus = DRAFT.toLowerCase();

test("chapter words, numerals and roman numerals all count", () => {
  assert.equal(chapterNumber("Fifteen"), 15);
  assert.equal(chapterNumber("twenty-three"), 23);
  assert.equal(chapterNumber("23"), 23);
  assert.equal(chapterNumber("XXIII"), 23);
  assert.deepEqual(chaptersMentioned("Chapter Fifteen and Chapter Twenty-Three, and chapters 4"), [15, 23, 4]);
});

test("passagesFor brings in the chapter of the quote and the chapters the note names", () => {
  const p = passagesFor(finding, DRAFT, CHAPTERS);
  assert.deepEqual(p.map((x) => x.label), ["CHAPTER FOURTEEN", "CHAPTER FIFTEEN"]);
  const prompt = buildDevFixPrompt({ title: "PoR", finding, passages: p });
  assert.match(prompt, /=== CHAPTER FIFTEEN ===/);
  assert.match(prompt, /Your recommendation: Cut James/);
});

test("parseDevPlans keeps only edits found in the draft that invent nothing, and strips dashes", () => {
  const raw = JSON.stringify({
    recommended: 1,
    plans: [
      { title: "Invented", approach: "x", edits: [{ where: "Ch 14", replace: "James looked at the board.", with: "Dr. Hargreave looked at the board." }] },
      {
        title: "Cut the admission — show it",
        approach: "Cut the line — let the action speak.",
        edits: [
          { where: "Chapter Fourteen", replace: "He was going to make the whole thing small enough to fit in his own pocket.", with: "" },
          { where: "Chapter Fifteen", replace: "words that are not in the draft", with: "x" },
        ],
      },
      { title: "Split the speech", approach: "Bruce on partnership.", edits: [{ where: "Chapter Fifteen", replace: "But you keep forgetting the pieces are people who love you back.", with: "You didn't ask me. Not once." }] },
    ],
  });
  const out = parseDevPlans(raw, DRAFT, corpus);
  assert.equal(out.plans.length, 2);
  assert.equal(out.recommended, 0, "the recommendation follows its plan when an earlier one is dropped");
  assert.equal(out.plans[0]!.edits.length, 1);
  assert.equal(out.plans[0]!.edits[0]!.after, "");
  assert.doesNotMatch(out.plans[0]!.title + out.plans[0]!.approach, /[—–]/);
  assert.ok(out.plans.length >= MIN_PLANS);
});

test("Revise it on my own is always offered last and never recommended", () => {
  const plan = { kind: "edits" as const, title: "A", approach: "a", edits: [{ where: null, before: "James said nothing.", after: "James looked away." }] };
  const w = withOnMyOwn([plan, { ...plan, title: "B" }], 1);
  assert.equal(w.plans.at(-1), ON_MY_OWN);
  assert.equal(w.recommended, 1);
  const bad = withOnMyOwn([plan], 5);
  assert.equal(bad.plans[bad.recommended]!.kind, "edits");
});

test("talking it through can offer a plan, checked like any other", () => {
  const prompt = buildDevChatPrompt({ title: "PoR", finding, passages: passagesFor(finding, DRAFT, CHAPTERS), plans: [], history: [{ role: "author", text: "Why cut it?" }], question: "Keep the pocket line?" });
  assert.match(prompt, /AUTHOR: Keep the pocket line\?/);
  const good = parseDevChat(
    JSON.stringify({ answer: "Keep it — but cut Bruce's line.", plan: { title: "Keep pocket", approach: "Cut Bruce's thesis.", edits: [{ where: "Chapter Fifteen", replace: "But you keep forgetting the pieces are people who love you back.", with: "" }] } }),
    DRAFT,
    corpus,
  )!;
  assert.doesNotMatch(good.answer, /[—–]/);
  assert.equal(good.plan!.edits.length, 1);
  const dropped = parseDevChat(JSON.stringify({ answer: "Try this.", plan: { title: "x", approach: "y", edits: [{ replace: "not in the draft", with: "z" }] } }), DRAFT, corpus)!;
  assert.equal(dropped.plan, null);
  assert.equal(dropped.droppedPlan, true);
  assert.equal(parseDevChat(JSON.stringify({ answer: "Just an answer." }), DRAFT, corpus)!.plan, null);
  assert.equal(houseStyle("arc — that he"), "arc, that he");
});

test("two-word chapter numbers resolve whole, and overlapping edits in a plan keep only the first", async () => {
  const { chapterNumberAt } = await import("./dev-fix.ts");
  assert.deepEqual(chaptersMentioned("in Chapter Twenty One and in chapter Fifteen and later"), [21, 15]);
  assert.equal(chapterNumberAt("TWENTY ONE"), 21);
  assert.equal(chapterNumberAt("Twenty and"), 20);
  const raw = JSON.stringify({
    plans: [
      {
        title: "Overlap",
        approach: "x",
        edits: [
          { replace: "Bruce turned in the car.", with: "Bruce turned." },
          { replace: "Bruce turned in the car. \"You are good at seeing the board.", with: "Bruce looked at him." },
        ],
      },
    ],
  });
  assert.equal(parseDevPlans(raw, DRAFT, corpus).plans[0]!.edits.length, 1);
});
