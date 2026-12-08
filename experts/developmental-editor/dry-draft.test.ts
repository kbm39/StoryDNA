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
import { DEVELOPMENTAL_EDITOR_VERSION } from "./contracts.ts";
import {
  DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_MAX_TOKENS,
  buildDevelopmentalDryDraftUserPrompt,
  runDevelopmentalEditorDryDraft,
  serializeBriefEntriesForPrompt,
} from "./dry-draft.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";

describe("developmental editor dry draft", () => {
  it("requires the exact spend acknowledgement", async () => {
    await assert.rejects(
      () =>
        runDevelopmentalEditorDryDraft({
          ack: "nope",
          manuscriptText: TWO_CHAPTER_AUDIT_FIXTURE.text,
        }),
      /Missing spend acknowledgement/,
    );
  });

  it("keeps worst-case one-call cost under the $2 hard cap for the fixture", () => {
    const prompt = buildDevelopmentalDryDraftUserPrompt({
      brief: DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF,
      manuscriptExcerpt: TWO_CHAPTER_AUDIT_FIXTURE.text,
      title: TWO_CHAPTER_AUDIT_FIXTURE.title,
    });
    const estimatedInputTokens = estimateInputTokensForHardCap(prompt.length, 2_000);
    const worst = estimateWorstCaseCallUsd({
      model: "claude-opus-4-8",
      estimatedInputTokens,
      maxOutputTokens: DEVELOPMENTAL_EDITOR_DRY_DRAFT_MAX_TOKENS,
    });
    assert.ok(
      worst <= DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD,
      `worst-case $${worst} should be ≤ $${DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD}`,
    );
  });

  it("builds a deterministic prompt from prioritized brief entries", () => {
    const serialized = serializeBriefEntriesForPrompt(
      DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF.entries,
    );
    assert.match(serialized, /#1 \[high \/ structure\]/);
    assert.match(serialized, /#2 \[medium \/ opening\]/);
    const prompt = buildDevelopmentalDryDraftUserPrompt({
      brief: DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF,
      manuscriptExcerpt: "CHAPTER ONE\n\nHello.",
    });
    assert.match(prompt, /NON-AUTHORITATIVE/);
    assert.match(prompt, /Structural Overview/);
    assert.match(prompt, /CHAPTER ONE/);
    assert.match(prompt, /Do NOT assign commercial grades/);
  });

  it("keeps Dev Coming Soon / disabled / out of production bootstrap", () => {
    const catalog = getExpertCatalogEntry("developmental_editor");
    assert.equal(catalog?.availability, "coming_soon");
    assert.equal(catalog?.selectionEnabled, false);
    assert.equal(developmentalEditorRuntimeDefinition().enabled, false);
    assert.equal(developmentalEditorRuntimeDefinition().expert_version, DEVELOPMENTAL_EDITOR_VERSION);

    clearExpertRuntimeRegistryForTests();
    bootstrapExpertRuntimeRegistry();
    assert.equal(getExpertRuntimeDefinition("developmental_editor"), null);
  });

  it("pins ack and hard-cap constants", () => {
    assert.equal(
      DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
      "I-ACKNOWLEDGE-DEVELOPMENTAL-EDITOR-DRY-DRAFT-SPEND",
    );
    assert.equal(DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD, 2);
  });
});
