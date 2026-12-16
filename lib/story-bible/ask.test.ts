import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAskPrompt, findPassages, parseAskAnswer, questionTerms, relevantEntries, type AskEntry } from "./ask.ts";

const entries: AskEntry[] = [
  { kind: "character", name: "Sofia Rodriguez", status: "confirmed", fields: { Summary: "Rafi and Lauren's daughter, 7 in Book Two." } },
  { kind: "character", name: "James Nichols", status: "confirmed", fields: { Summary: "Former SEAL, now a cop." } },
  { kind: "location", name: "Norfolk", status: "proposed", fields: { Summary: "Where James docks." } },
];

test("questionTerms finds bible names by first name and keeps other proper nouns", () => {
  const t = questionTerms("How old is Sofia in Price of Redemption?", entries);
  assert.ok(t.includes("Sofia Rodriguez"));
  assert.ok(t.includes("Sofia"));
  assert.ok(t.includes("Price"));
  assert.ok(!t.includes("How"));
});

test("relevantEntries ranks named entries first", () => {
  const r = relevantEntries(entries, ["Sofia Rodriguez", "Sofia"]);
  assert.equal(r[0]!.name, "Sofia Rodriguez");
  assert.equal(r.length, 1);
});

test("findPassages returns paragraphs that mention the terms, with book and chapter", () => {
  const text = "CHAPTER ONE\n\nSofia turned seven that spring and asked for a bike.\n\nThe truck would not start.";
  const books = [{ title: "Price of Redemption", order: 2, text, chapters: [{ title: "CHAPTER ONE", start: 0, end: text.length }] }];
  const p = findPassages(books, ["Sofia"]);
  assert.equal(p.length, 1);
  assert.equal(p[0]!.chapter, "CHAPTER ONE");
  assert.match(p[0]!.text, /turned seven/);
});

test("the prompt carries the question, bible status and passages", () => {
  const prompt = buildAskPrompt({
    question: "How old is Sofia?",
    bookTitle: "Price of Redemption",
    seriesTitle: "JTHE",
    books: [{ title: "Price of Redemption", order: 2 }],
    entries: [entries[0]!],
    passages: [{ book: "Price of Redemption", chapter: "CHAPTER ONE", text: "Sofia turned seven.", score: 1 }],
  });
  assert.match(prompt, /\[confirmed\] character "Sofia Rodriguez"/);
  assert.match(prompt, /Book 2: Price of Redemption/);
  assert.match(prompt, /Sofia turned seven/);
});

test("parseAskAnswer keeps sources and contradictions and removes dashes", () => {
  const a = parseAskAnswer(
    '```json\n{"answer":"She is 7 — per the bible.","confidence":"certain","sources":[{"kind":"bible","label":"Sofia Rodriguez","quote":"7 in Book Two"}],"contradictions":[{"summary":"Book Three says 5.","quotes":[{"label":"The Student, Chapter 2","quote":"five-year-old Sofia"}]}]}\n```',
  );
  assert.ok(a);
  assert.equal(a!.answer, "She is 7, per the bible.");
  assert.equal(a!.sources[0]!.kind, "bible");
  assert.equal(a!.contradictions[0]!.quotes.length, 1);
  assert.equal(parseAskAnswer("no json"), null);
});
