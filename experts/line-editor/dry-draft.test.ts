import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/registry/in-code.ts";
import {
  estimateInputTokensForHardCap,
  estimateWorstCaseCallUsd,
  TWO_CHAPTER_AUDIT_FIXTURE,
} from "@/experts/literary-agent/two-chapter-paid-audit.ts";
import { LINE_EDITOR_VERSION } from "./contracts.ts";
import {
  LINE_DRY_DRAFT_FIXTURE_BRIEF,
  LINE_EDITOR_DRY_DRAFT_ACK,
  LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD,
  LINE_EDITOR_DRY_DRAFT_MAX_TOKENS,
  buildLineDryDraftUserPrompt,
  runLineEditorDryDraft,
  serializeBriefEntriesForPrompt,
} from "./dry-draft.ts";
import { lineEditorRuntimeDefinition } from "./runtime-definition.ts";

describe("line editor dry draft", () => {
  it("requires the exact spend acknowledgement", async () => {
    await assert.rejects(
      () =>
        runLineEditorDryDraft({
          ack: "nope",
          manuscriptText: TWO_CHAPTER_AUDIT_FIXTURE.text,
        }),
      /Missing spend acknowledgement/,
    );
  });

  it("keeps worst-case one-call cost under the $2 hard cap for the fixture", () => {
    const prompt = buildLineDryDraftUserPrompt({
      brief: LINE_DRY_DRAFT_FIXTURE_BRIEF,
      manuscriptExcerpt: TWO_CHAPTER_AUDIT_FIXTURE.text,
      title: TWO_CHAPTER_AUDIT_FIXTURE.title,
    });
    const estimatedInputTokens = estimateInputTokensForHardCap(prompt.length, 2_000);
    const worst = estimateWorstCaseCallUsd({
      model: "claude-opus-4-8",
      estimatedInputTokens,
      maxOutputTokens: LINE_EDITOR_DRY_DRAFT_MAX_TOKENS,
    });
    assert.ok(
      worst <= LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD,
      `worst-case $${worst} should be ≤ $${LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD}`,
    );
  });

  it("builds a deterministic prompt from prioritized brief entries", () => {
    const serialized = serializeBriefEntriesForPrompt(LINE_DRY_DRAFT_FIXTURE_BRIEF.entries);
    assert.match(serialized, /#1 \[high \/ dialogue\]/);
    assert.match(serialized, /#2 \[low \/ prose\]/);
    const prompt = buildLineDryDraftUserPrompt({
      brief: LINE_DRY_DRAFT_FIXTURE_BRIEF,
      manuscriptExcerpt: "CHAPTER ONE\n\nHello.",
    });
    assert.match(prompt, /NON-AUTHORITATIVE/);
    assert.match(prompt, /Prose Overview/);
    assert.match(prompt, /CHAPTER ONE/);
    assert.match(prompt, /Do NOT assign commercial grades/);
    assert.match(prompt, /Do NOT perform developmental structural rewriting/);
  });

  it("keeps Line Coming Soon / disabled / out of production bootstrap", () => {
    const catalog = getExpertCatalogEntry("line_editor");
    assert.equal(catalog?.availability, "coming_soon");
    assert.equal(catalog?.selectionEnabled, false);
    assert.equal(lineEditorRuntimeDefinition().enabled, false);
    assert.equal(lineEditorRuntimeDefinition().expert_version, LINE_EDITOR_VERSION);

    clearExpertRuntimeRegistryForTests();
    bootstrapExpertRuntimeRegistry();
    assert.equal(getExpertRuntimeDefinition("line_editor"), null);
  });

  it("pins ack and hard-cap constants", () => {
    assert.equal(LINE_EDITOR_DRY_DRAFT_ACK, "I-ACKNOWLEDGE-LINE-EDITOR-DRY-DRAFT-SPEND");
    assert.equal(LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD, 2);
  });
});
