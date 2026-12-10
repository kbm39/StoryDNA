import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractFirstNChaptersOrTruncate,
  extractSelectedChaptersOrTruncate,
  listMilitaryExpertChapterHeadings,
} from "./live-hard-cap.ts";

const MANUSCRIPT = [
  "CHAPTER 1\n\nAlpha squad staged at the berm.",
  "CHAPTER 2\n\nThe captain signed the op order.",
  "CHAPTER 3\n\nConvoy rolled before dawn.",
].join("\n\n");

describe("Military Expert chapter listing / selected excerpt", () => {
  it("lists CHAPTER headings with indices", () => {
    const chapters = listMilitaryExpertChapterHeadings(MANUSCRIPT);
    assert.equal(chapters.length, 3);
    assert.equal(chapters[0]?.title, "CHAPTER 1");
    assert.equal(chapters[1]?.index, 1);
    assert.equal(chapters[2]?.title, "CHAPTER 3");
  });

  it("extracts selected chapters (not only first-N)", () => {
    const excerpt = extractSelectedChaptersOrTruncate(MANUSCRIPT, [2, 0], {
      maxChapters: 2,
      maxChars: 40_000,
    });
    assert.match(excerpt, /CHAPTER 1/);
    assert.match(excerpt, /CHAPTER 3/);
    assert.doesNotMatch(excerpt, /CHAPTER 2/);
  });

  it("falls back to first-N when selection empty", () => {
    const selected = extractSelectedChaptersOrTruncate(MANUSCRIPT, [], {
      maxChapters: 2,
      maxChars: 40_000,
    });
    const firstN = extractFirstNChaptersOrTruncate(MANUSCRIPT, 2, 40_000);
    assert.equal(selected, firstN);
    assert.match(selected, /CHAPTER 1/);
    assert.match(selected, /CHAPTER 2/);
    assert.doesNotMatch(selected, /CHAPTER 3/);
  });
});
