import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectAdvertisedModuleRefs } from "@/lib/expert-review-engine/collect-module-refs.ts";
import { verifyAdvertisedModuleRefs } from "@/lib/expert-review-engine/verify-module-refs.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_HANDOFF_BRIEF,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
  buildInvalidLineEditorReview,
  buildValidLineEditorReview,
} from "./fixtures.ts";
import { normalizeLineEditorReview } from "./normalization.ts";
import { publishLineEditorReviewDraft } from "./publish-draft.ts";
import { classifyLineEditorRepairNeed, repairLineEditorReview } from "./repair.ts";
import { buildLineEditorReviewFromBrief } from "./review-from-brief.ts";
import { lineEditorRuntimeDefinition } from "./runtime-definition.ts";
import { validateLineEditorReview } from "./validation.ts";

describe("Line Editor plugins", () => {
  it("wires validation, repair, and normalization plugin refs", () => {
    const runtime = lineEditorRuntimeDefinition();
    assert.equal(runtime.validation_plugins[0]?.exportName, "validateLineEditorReview");
    assert.equal(runtime.repair_plugins[0]?.exportName, "repairLineEditorReview");
    assert.equal(runtime.normalization_plugins[0]?.exportName, "normalizeLineEditorReview");
    assert.equal(runtime.publishing_policy.authoritative, false);
    assert.equal(runtime.enabled, true);
  });

  it("resolves advertised plugin module exports", async () => {
    const runtime = lineEditorRuntimeDefinition();
    const refs = collectAdvertisedModuleRefs(runtime);
    assert.ok(refs.some((ref) => ref.logicalId === "validation:line_editor_review"));
    assert.ok(refs.some((ref) => ref.logicalId === "repair:line_editor_review"));
    assert.ok(refs.some((ref) => ref.logicalId === "normalization:line_editor_review"));
    const verified = await verifyAdvertisedModuleRefs(runtime);
    assert.equal(verified.ok, true, verified.ok ? "" : verified.failures.map((f) => f.reason).join("; "));
  });

  it("validates and normalizes a fixture review", () => {
    const definitionHash = lineEditorRuntimeDefinition().runtime_versions.definition_hash;
    const review = buildValidLineEditorReview({ definition_hash: definitionHash });
    const normalized = normalizeLineEditorReview(review);
    const validation = validateLineEditorReview(normalized, {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(validation.ok, true, validation.errors.join("; "));
    assert.equal(normalized.authoritative, false);
    assert.equal(normalized.findings[0]?.priority_rank, 1);
  });

  it("rejects commercial / ungrounded draft output", () => {
    const result = validateLineEditorReview(buildInvalidLineEditorReview());
    assert.equal(result.ok, false);
    assert.ok(
      result.errors.some((error) =>
        /letter grade|acquisition|manuscript_evidence|success_criterion/i.test(error),
      ),
    );
  });

  it("requires suggested_alternatives on findings and seeds them during repair", () => {
    const definitionHash = lineEditorRuntimeDefinition().runtime_versions.definition_hash;
    const withoutAlternatives = buildValidLineEditorReview({
      definition_hash: definitionHash,
      findings: [
        {
          ...buildValidLineEditorReview().findings[0]!,
          suggested_alternatives: [],
        },
      ],
    });
    const rejected = validateLineEditorReview(withoutAlternatives, {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(rejected.ok, false);
    assert.ok(
      rejected.errors.some((error) => /suggested_alternatives/i.test(error)),
      rejected.errors.join("; "),
    );

    const repaired = repairLineEditorReview(withoutAlternatives, {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(repaired.decision, "deterministic_cleanup_allowed");
    assert.equal(repaired.validation.ok, true);
    assert.ok((repaired.review.findings[0]?.suggested_alternatives.length ?? 0) >= 1);
    assert.ok(
      repaired.repairs_applied.includes("seeded_suggested_alternatives_from_recommendation"),
    );
  });

  it("allows ordinary revision-pass language without treating it as acquisition", () => {
    const definitionHash = lineEditorRuntimeDefinition().runtime_versions.definition_hash;
    const review = buildValidLineEditorReview({
      definition_hash: definitionHash,
      summary: "On the next revision pass, tighten dialogue rhythm under pressure.",
      findings: [
        {
          ...buildValidLineEditorReview().findings[0]!,
          observation: "The scene needs another revision pass for voice distinction.",
          recommendation: "Use the next revision pass to restore character-specific speech.",
        },
      ],
    });
    const result = validateLineEditorReview(normalizeLineEditorReview(review), {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(result.ok, true, result.errors.join("; "));
  });

  it("repairs trim/id issues deterministically and rejects unsafe output", () => {
    const definitionHash = lineEditorRuntimeDefinition().runtime_versions.definition_hash;
    const dirty = buildValidLineEditorReview({
      definition_hash: definitionHash,
      summary: "  Needs clearer dialogue pressure.  ",
      findings: [
        {
          ...buildValidLineEditorReview().findings[0]!,
          finding_id: "  ",
          title: "  Dialogue flattens under pressure  ",
        },
      ],
    });
    const repaired = repairLineEditorReview(dirty, { expectedDefinitionHash: definitionHash });
    assert.equal(repaired.decision, "deterministic_cleanup_allowed");
    assert.equal(repaired.validation.ok, true);
    assert.ok(repaired.review.findings[0]?.finding_id.trim());

    assert.equal(classifyLineEditorRepairNeed(buildInvalidLineEditorReview()), "reject_output");
  });

  it("soft-fills lowercase priority high to High", () => {
    const definitionHash = lineEditorRuntimeDefinition().runtime_versions.definition_hash;
    const dirty = buildValidLineEditorReview({
      definition_hash: definitionHash,
      // Model often emits lowercase; contract requires PascalCase.
      priority: "high" as never,
    });
    const repaired = repairLineEditorReview(dirty, { expectedDefinitionHash: definitionHash });
    assert.equal(repaired.decision, "deterministic_cleanup_allowed");
    assert.equal(repaired.validation.ok, true, repaired.validation.errors.join("; "));
    assert.equal(repaired.review.priority, "High");
    assert.ok(repaired.repairs_applied.includes("soft_filled_priority_enum"));
  });

  it("publishes an in-memory non-authoritative draft from the handoff brief", () => {
    const review = buildLineEditorReviewFromBrief({
      brief: FIXTURE_HANDOFF_BRIEF,
      manuscript_id: FIXTURE_MANUSCRIPT_ID,
      manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
      content_hash: FIXTURE_CONTENT_HASH,
    });
    const published = publishLineEditorReviewDraft(review);
    assert.equal(published.ok, true);
    if (!published.ok) return;
    assert.equal(published.authoritative, false);
    assert.equal(published.rpc_name, "publish_line_editor_review_draft");
    assert.equal(published.review.findings.length, 2);
    assert.equal(published.review.intake_brief_entry_count, 2);
    assert.equal(published.review.provenance.source, "literary_agent_handoff");
    for (const finding of published.review.findings) {
      assert.ok(
        finding.suggested_alternatives.length >= 1,
        `${finding.finding_id} missing suggested_alternatives`,
      );
    }
  });

  it("rejects draft publish when definition_hash does not match the runtime pin", () => {
    const expected = lineEditorRuntimeDefinition().runtime_versions.definition_hash;
    const mismatched = buildValidLineEditorReview({
      definition_hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      provenance: {
        ...buildValidLineEditorReview().provenance,
        definition_hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      },
    });
    const published = publishLineEditorReviewDraft(mismatched, {
      expectedDefinitionHash: expected,
    });
    assert.equal(published.ok, false);
    if (published.ok) return;
    assert.ok(
      published.validation.errors.some((error) => /definition_hash/i.test(error)),
      published.validation.errors.join("; "),
    );
  });
});
