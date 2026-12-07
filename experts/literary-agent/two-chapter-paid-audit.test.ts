import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractFirstNChapters,
  estimateWorstCaseCallUsd,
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

  it("keeps hard-cap worst-case for two Opus calls under $5 for this fixture", () => {
    const inputTokens = Math.ceil(TWO_CHAPTER_AUDIT_FIXTURE.text.length / 4) + 4_000;
    const memoHigh = estimateWorstCaseCallUsd({
      model: "claude-opus-4-8",
      estimatedInputTokens: inputTokens,
      maxOutputTokens: 16_000,
    });
    const rubricHigh = estimateWorstCaseCallUsd({
      model: "claude-opus-4-8",
      estimatedInputTokens: inputTokens + 8_000,
      maxOutputTokens: 8_000,
    });
    assert.ok(memoHigh + rubricHigh < LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD);
    assert.equal(LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD, 5);
  });
});
