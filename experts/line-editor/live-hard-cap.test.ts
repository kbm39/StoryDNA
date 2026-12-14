import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractFirstNChaptersOrTruncate,
  extractSelectedChaptersOrTruncate,
  listLineEditorChapterHeadings,
} from "./live-hard-cap.ts";

const SAMPLE = [
  "CHAPTER 1",
  "",
  "Opening prose.",
  "",
  "CHAPTER 2",
  "",
  "Middle prose.",
  "",
  "CHAPTER 3",
  "",
  "Closing prose.",
].join("\n");

describe("Line Editor live hard-cap chapter picks", () => {
  it("lists CHAPTER headings with 0-based indices", () => {
    const headings = listLineEditorChapterHeadings(SAMPLE);
    assert.equal(headings.length, 3);
    assert.equal(headings[0]?.index, 0);
    assert.equal(headings[0]?.title, "CHAPTER 1");
    assert.equal(headings[2]?.title, "CHAPTER 3");
  });

  it("extracts selected chapters in order under the char budget", () => {
    const excerpt = extractSelectedChaptersOrTruncate(SAMPLE, [2, 0], {
      maxChapters: 2,
      maxChars: 40_000,
    });
    assert.match(excerpt, /CHAPTER 1/);
    assert.match(excerpt, /CHAPTER 3/);
    assert.doesNotMatch(excerpt, /CHAPTER 2/);
  });

  it("falls back to first-N when indices are empty", () => {
    const selected = extractSelectedChaptersOrTruncate(SAMPLE, [], {
      maxChapters: 1,
      maxChars: 40_000,
    });
    const first = extractFirstNChaptersOrTruncate(SAMPLE, 1, 40_000);
    assert.equal(selected, first);
  });
});

it("chapter headings with a title after a colon are detected", () => {
  const text = [
    "ELEVEN SECONDS",
    "",
    "CHAPTER ONE: ELEVEN SECONDS",
    "",
    "The informant was late.",
    "",
    "CHAPTER TWO: THE FATHER WHO DOESN’T SHAKE",
    "",
    "He did not shake.",
    "",
    "Chapter 3. Breakfast with the Devil",
    "",
    "Coffee.",
  ].join("\n");
  const headings = listLineEditorChapterHeadings(text);
  assert.equal(headings.length, 3);
  assert.equal(headings[0]!.title, "CHAPTER ONE: ELEVEN SECONDS");
  assert.ok(text.slice(headings[1]!.start, headings[1]!.end).includes("He did not shake."));
  assert.ok(!text.slice(headings[0]!.start, headings[0]!.end).includes("He did not shake."));
});
