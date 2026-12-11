import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF } from "@/experts/developmental-editor/dry-draft.ts";
import { DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK } from "@/experts/developmental-editor/dry-draft-constants.ts";
import { getExpertCatalogEntry, EXPERT_CATALOG_ENTRIES } from "@/lib/expert-catalog.ts";
import { isDevelopmentalEditorDryDraftUiAllowed } from "./allow.ts";
import { runDevelopmentalEditorDryDraftForManuscript } from "./run.ts";
import { isAllowedSecFetchSite } from "./sec-fetch.ts";
import type { ManuscriptDryDraftContext } from "./run.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

function context(
  overrides: Partial<ManuscriptDryDraftContext> = {},
): ManuscriptDryDraftContext {
  return {
    title: "Harbor Signal",
    manuscriptText: "CHAPTER ONE\n\nOpening beat.\n\nCHAPTER TWO\n\nMiddle pressure.\n",
    issues: [
      {
        id: "iss-1",
        manuscript_id: "ms-1",
        review_id: "rev-1",
        text: "Middle loses causal pressure after the ferry handoff.",
        area: "structure",
        severity: "high",
        source_section: "Story Assessment",
        success_criterion: "Each beat forces a worse choice.",
        owning_reviewer: "literary_agent",
        resolution_status: "open",
        verified_at: null,
        verification_note: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    candidates: [],
    memoContent: null,
    ...overrides,
  };
}

describe("Developmental Editor dry-draft UI", () => {
  it("wires manuscript page + intake panel without flipping catalog selection", () => {
    const page = readFileSync(join(ROOT, "app/manuscripts/[id]/page.tsx"), "utf8");
    const panel = readFileSync(
      join(ROOT, "app/manuscripts/[id]/DevelopmentalEditorComingSoonPanel.tsx"),
      "utf8",
    );
    const runner = readFileSync(
      join(ROOT, "app/manuscripts/[id]/DevelopmentalEditorDryDraftRunner.tsx"),
      "utf8",
    );
    const action = readFileSync(
      join(ROOT, "app/actions/developmental-editor-dry-draft.ts"),
      "utf8",
    );

    assert.match(page, /isDevelopmentalEditorDryDraftUiAllowed/);
    assert.match(page, /dryDraftUiAllowed=\{showDevelopmentalDryDraft\}/);
    assert.match(panel, /DevelopmentalEditorDryDraftRunner/);
    assert.match(panel, /Execute Developmental Editor/);
    assert.doesNotMatch(panel, /Coming Soon/);
    assert.match(runner, /runDevelopmentalEditorDryDraftAction/);
    assert.match(runner, /Run Developmental dry draft/);
    assert.match(action, /sec-fetch-site/);
    assert.doesNotMatch(runner, /from \"@\/experts\/developmental-editor\/dry-draft\.ts\"/);

    const catalog = getExpertCatalogEntry("developmental_editor");
    assert.equal(catalog?.availability, "available");
    assert.equal(catalog?.selectionEnabled, true);
    assert.equal(
      EXPERT_CATALOG_ENTRIES.some(
        (entry) => entry.key === "developmental_editor" && entry.selectionEnabled,
      ),
      true,
    );
  });

  it("fails closed in Production and on Vercel production", async () => {
    const previousNode = process.env.NODE_ENV;
    const previousVercel = process.env.VERCEL_ENV;
    const previousStory = process.env.STORYDNA_ENV;
    try {
      process.env.NODE_ENV = "production";
      delete process.env.VERCEL_ENV;
      delete process.env.STORYDNA_ENV;
      assert.equal(isDevelopmentalEditorDryDraftUiAllowed(), false);
      const blocked = await runDevelopmentalEditorDryDraftForManuscript({
        manuscriptId: "ms-1",
        ack: DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
      });
      assert.equal(blocked.ok, false);
      if (!blocked.ok) assert.equal(blocked.error_code, "dry_draft_ui_not_allowed");

      process.env.NODE_ENV = "development";
      process.env.VERCEL_ENV = "production";
      assert.equal(isDevelopmentalEditorDryDraftUiAllowed(), false);

      process.env.NODE_ENV = "development";
      delete process.env.VERCEL_ENV;
      delete process.env.STORYDNA_ENV;
      assert.equal(isDevelopmentalEditorDryDraftUiAllowed(), true);
    } finally {
      if (previousNode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNode;
      if (previousVercel === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = previousVercel;
      if (previousStory === undefined) delete process.env.STORYDNA_ENV;
      else process.env.STORYDNA_ENV = previousStory;
    }
  });

  it("refuses cross-site writes and missing ack", async () => {
    assert.equal(isAllowedSecFetchSite(null), true);
    assert.equal(isAllowedSecFetchSite("same-origin"), true);
    assert.equal(isAllowedSecFetchSite("none"), true);
    assert.equal(isAllowedSecFetchSite("cross-site"), false);

    const previousNode = process.env.NODE_ENV;
    const previousKey = process.env.ANTHROPIC_API_KEY;
    try {
      process.env.NODE_ENV = "development";
      delete process.env.VERCEL_ENV;
      process.env.ANTHROPIC_API_KEY = "test-key";

      const cross = await runDevelopmentalEditorDryDraftForManuscript({
        manuscriptId: "ms-1",
        ack: DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
        secFetchSite: "cross-site",
        loadContext: async () => context(),
      });
      assert.equal(cross.ok, false);
      if (!cross.ok) assert.equal(cross.error_code, "cross_site_forbidden");

      const noAck = await runDevelopmentalEditorDryDraftForManuscript({
        manuscriptId: "ms-1",
        ack: "",
        secFetchSite: "same-origin",
        loadContext: async () => context(),
      });
      assert.equal(noAck.ok, false);
      if (!noAck.ok) assert.equal(noAck.error_code, "ack_required");
    } finally {
      if (previousNode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNode;
      if (previousKey === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previousKey;
    }
  });

  it("returns non-authoritative draft content from the intake brief path", async () => {
    const previousNode = process.env.NODE_ENV;
    const previousKey = process.env.ANTHROPIC_API_KEY;
    try {
      process.env.NODE_ENV = "development";
      delete process.env.VERCEL_ENV;
      process.env.ANTHROPIC_API_KEY = "test-key";

      const result = await runDevelopmentalEditorDryDraftForManuscript({
        manuscriptId: "ms-1",
        ack: DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
        secFetchSite: "same-origin",
        loadContext: async () => context(),
        runDraft: async () => ({
          ok: true,
          draftId: "developmental-editor-dry-draft-v1",
          authoritative: false,
          status: "dry_draft_non_authoritative",
          expert_key: "developmental_editor",
          expert_version: "v1.0.0-draft",
          hardCapUsd: 2,
          chapters: 2,
          model: "claude-opus-4-8",
          wordCount: 12,
          draftChars: 40,
          accruedUsd: 0.01,
          costUsd: 0.01,
          usage: {
            inputTokens: 10,
            outputTokens: 20,
            cachedTokens: 0,
            cacheCreationTokens: 0,
          },
          blockedByHardCap: false,
          draftContent: "## Structural Overview\n\nFixture dry draft.",
          draftPreview: "## Structural Overview",
          rates: { input: 5, output: 25, cacheRead: 0.5, cacheWrite5m: 6.25 },
        }),
      });

      assert.equal(result.ok, true);
      if (result.ok) {
        assert.equal(result.authoritative, false);
        assert.equal(result.status, "dry_draft_non_authoritative");
        assert.match(result.draftContent, /Structural Overview/);
        assert.ok(result.briefEntryCount >= 1);
        assert.equal(result.brief.brief_version, DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF.brief_version);
      }
    } finally {
      if (previousNode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNode;
      if (previousKey === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previousKey;
    }
  });
});
