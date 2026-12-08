import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractFirstNChapters,
  estimateInputTokensForHardCap,
  estimateWorstCaseCallUsd,
  LiteraryAgentChapterExtractionError,
  LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD,
  TWO_CHAPTER_AUDIT_FIXTURE,
} from "./two-chapter-paid-audit.ts";

describe("literary agent two-chapter paid audit helpers", () => {
  it("extracts exactly the first two chapters from the fixture", () => {
    const sliced = extractFirstNChapters(TWO_CHAPTER_AUDIT_FIXTURE.text, 2);
    assert.match(sliced, /^CHAPTER ONE/m);
    assert.match(sliced, /CHAPTER TWO/);
    assert.equal(/\bCHAPTER THREE\b/i.test(sliced), false);
    assert.ok(sliced.length < TWO_CHAPTER_AUDIT_FIXTURE.text.length + 1);
  });

  it("refuses manuscripts with no CHAPTER headings", () => {
    assert.throws(
      () => extractFirstNChapters("Part 1\n\nOnce upon a time…\n\nPart 2\n\nLater…", 2),
      LiteraryAgentChapterExtractionError,
    );
  });

  it("keeps hard-cap worst-case for two Opus calls under $5 for this fixture", () => {
    const inputTokens = estimateInputTokensForHardCap(TWO_CHAPTER_AUDIT_FIXTURE.text.length);
    const memoHigh = estimateWorstCaseCallUsd({
      model: "claude-opus-4-8",
      estimatedInputTokens: inputTokens,
      maxOutputTokens: 16_000,
    });
    const rubricHigh = estimateWorstCaseCallUsd({
      model: "claude-opus-4-8",
      estimatedInputTokens: inputTokens + estimateInputTokensForHardCap(8_000, 0),
      maxOutputTokens: 8_000,
    });
    assert.ok(memoHigh + rubricHigh < LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD);
    assert.equal(LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD, 5);
  });

  it("uses a conservative token estimate above chars/4", () => {
    const chars = 46_112;
    const conservative = estimateInputTokensForHardCap(chars);
    const naive = Math.ceil(chars / 4) + 4_000;
    assert.ok(conservative > naive);
    // Observed Student Ch1–2 ~21.6k input tokens; stay above that floor.
    assert.ok(conservative > 21_000);
  });
});
