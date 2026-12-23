import assert from "node:assert/strict";
import { test } from "node:test";
import { brokenPunctuation, matchQuoteStyle, mechanicalFault } from "./mechanics.ts";
import {
  buildStoryCheckPrompt,
  checkKey,
  clearedForBook,
  currentCheck,
  draftKey,
  parseStoryChecks,
  relevantDecisions,
  type CheckableEdit,
} from "./story-check.ts";
import { numberedManuscript, wholeStorySystem } from "./whole-book.ts";

// Invented passages shaped like faults found in a real tracked-changes file.
const PARAS = [
  "The blade opened Tom’s forearm to the bone. He felt the cold before the pain.",
  "“You’d owe me a new hat if I let you leave with that boy,” he said. “So put him down. Now.”",
  "“A new hat? That’s what you’re worried about?”",
  "“We don’t hand it over. We use it. We open these accounts ourselves and empty them.”",
  "Blood ran through the bandage in time with his heartbeat.",
  "“The surgeon is repairing the artery,” the nurse said.",
];
const DRAFT = PARAS.join("\n\n");
const HASH = draftKey(DRAFT);
const edit = (id: string, before: string, after: string): CheckableEdit => ({ id, expert: "Medical Expert", title: "Wound", before, after });

test("a sentence left beside its replacement is caught", () => {
  const f = mechanicalFault(PARAS, "“You’d owe me a new hat if I let you leave with that boy,”", "“I’m not letting you leave with that boy. So put him down. Now.”");
  assert.equal(f?.paragraph, 2);
  assert.match(f!.why, /so put him down/);
  assert.ok(mechanicalFault(PARAS, "We open these accounts ourselves", "We don’t hand it over. We use it. We open these accounts"));
});

test("colliding punctuation and new dashes are caught, clean edits are not", () => {
  assert.ok(brokenPunctuation("It was close.", "It was close.,"));
  assert.equal(brokenPunctuation("He waited…", "He waited… and left. “No.”"), null);
  assert.match(mechanicalFault(PARAS, "He felt the cold before the pain.", "He felt cold \u2014 then pain.")!.why, /dash/);
  assert.equal(mechanicalFault(PARAS, "He felt the cold before the pain.", "The cold came before the pain."), null);
  assert.equal(mechanicalFault(PARAS, "He felt the cold before the pain.", ""), null);
});

test("quotes in an edit follow the book", () => {
  assert.equal(matchQuoteStyle(`"It's his," she said. "He said 'no' twice. Get 'em."`, DRAFT), "“It’s his,” she said. “He said ‘no’ twice. Get ’em.”");
  assert.equal(matchQuoteStyle(`"It's his."`, `"Plain," she said. "It's plain."`), `"It's his."`);
});

test("the book is sent whole, numbered, first and cached; the instructions follow", () => {
  const s = wholeStorySystem(DRAFT, "BE THE EXPERT");
  assert.equal(s.length, 2);
  assert.ok(s[0]!.cache_control);
  assert.ok(s[0]!.text.includes("[6] “The surgeon is repairing the artery,”"));
  assert.ok(s[1]!.text.startsWith("BE THE EXPERT"));
  assert.equal(wholeStorySystem(DRAFT, "ANOTHER")[0]!.text, s[0]!.text);
  assert.equal(numberedManuscript("  "), null);
  assert.deepEqual(wholeStorySystem("", "ALONE"), [{ type: "text", text: "ALONE" }]);
});

const batch = [
  edit("a", "The blade opened Tom’s forearm to the bone.", "The blade missed the big vessels."),
  edit("b", "He felt the cold before the pain.", "Cold came first."),
  edit("c", "“A new hat? That’s what you’re worried about?”", ""),
];
const decisions = [{ name: "The hat joke stays", detail: "Kept on purpose; it marks Tom’s humor." }];
const parse = (edits: unknown[]) => parseStoryChecks({ raw: JSON.stringify({ edits }), batch, paras: PARAS, decisions, draftHash: HASH });

test("a later scene that contradicts an edit is quoted with its true paragraph", () => {
  const r = parse([
    { id: "e1", verdict: "rework", why: "The surgeon repairs an artery later.", quote: "The surgeon is repairing the artery", where: "5", rework: "The blade went deep into Tom’s forearm." },
    { id: "e2", verdict: "fits" },
    { id: "e3", verdict: "hold", why: "You kept this joke.", quote: "Kept on purpose", where: "D1" },
  ]);
  assert.equal(r.get("a")!.verdict, "reworked");
  assert.equal(r.get("a")!.proof_source, "Paragraph 6");
  assert.equal(r.get("b")!.verdict, "fits");
  assert.equal(r.get("c")!.verdict, "held");
  assert.match(r.get("c")!.proof_source!, /hat joke/);
});

test("an invented quote is never shown as proof, and silence is not a pass", () => {
  const r = parse([{ id: "e1", verdict: "hold", why: "Breaks later.", quote: "words that are nowhere in the book", where: "6" }]);
  assert.equal(r.get("a")!.verdict, "held");
  assert.equal(r.get("a")!.proof, null);
  assert.equal(r.has("b"), false);
  assert.equal(parseStoryChecks({ raw: "sorry", batch, paras: PARAS, decisions, draftHash: HASH }).size, 0);
});

test("a rework that repeats the page or the rejected wording is not offered", () => {
  for (const rework of ["The blade missed the big vessels.", "He felt the cold before the pain."]) {
    const r = parse([{ id: "e1", verdict: "rework", why: "x", quote: "", where: "", rework }]);
    assert.equal(r.get("a")!.verdict, "held");
    assert.equal(r.get("a")!.rework, null);
  }
});

test("only checked edits reach the book, and a new draft or wording needs a new check", () => {
  const c = parse([{ id: "e2", verdict: "fits" }]).get("b")!;
  const e = batch[1]!;
  assert.ok(clearedForBook(currentCheck(c, HASH, e.before, e.after)));
  assert.equal(currentCheck(c, draftKey(`${DRAFT} More.`), e.before, e.after), null);
  assert.equal(currentCheck(c, HASH, e.before, "Other words."), null);
  assert.ok(!clearedForBook(null));
  const held = { ...c, verdict: "held" as const };
  assert.ok(!clearedForBook(held));
  assert.ok(clearedForBook({ ...held, overruled: true }));
  assert.equal(c.key, checkKey(HASH, e.before, e.after));
});

test("the decision that governs a passage is found among hundreds", () => {
  const many = Array.from({ length: 500 }, (_, i) => ({ name: `Ruling ${i}`, detail: `Chapter ${i} keeps its street name and weather.` }));
  many.splice(250, 0, { name: "Forearm wound", detail: "The blade opens the forearm to the bone; do not soften." });
  const got = relevantDecisions(many, batch, 20);
  assert.ok(got.length <= 20);
  assert.ok(got.some((d) => d.name === "Forearm wound"));
});

test("the prompt shows where each edit sits and what else is changing", () => {
  const p = buildStoryCheckPrompt({ title: "T", paras: PARAS, batch: batch.slice(0, 1), all: batch, decisions });
  assert.match(p, /\[e1\] Medical Expert, paragraph 1/);
  assert.match(p, /paragraph 3: .* becomes "\[CUT\]"/);
  assert.match(p, /D1\. The hat joke stays/);
});
