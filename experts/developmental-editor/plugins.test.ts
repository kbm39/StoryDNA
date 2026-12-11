import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectAdvertisedModuleRefs } from "@/lib/expert-review-engine/collect-module-refs.ts";
import { verifyAdvertisedModuleRefs } from "@/lib/expert-review-engine/verify-module-refs.ts";
import {
  buildInvalidDevelopmentalEditorReview,
  buildValidDevelopmentalEditorReview,
} from "./fixtures.ts";
import { normalizeDevelopmentalEditorReview } from "./normalization.ts";
import { publishDevelopmentalEditorReviewDraft } from "./publish-draft.ts";
import {
  classifyDevelopmentalEditorRepairNeed,
  repairDevelopmentalEditorReview,
} from "./repair.ts";
import { buildDevelopmentalEditorReviewFromBrief } from "./review-from-brief.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";
import { validateDevelopmentalEditorReview } from "./validation.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_HANDOFF_BRIEF,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
} from "./fixtures.ts";

describe("Developmental Editor plugins", () => {
  it("wires validation, repair, and normalization plugin refs", () => {
    const runtime = developmentalEditorRuntimeDefinition();
    assert.equal(runtime.validation_plugins[0]?.exportName, "validateDevelopmentalEditorReview");
    assert.equal(runtime.repair_plugins[0]?.exportName, "repairDevelopmentalEditorReview");
    assert.equal(runtime.normalization_plugins[0]?.exportName, "normalizeDevelopmentalEditorReview");
    assert.equal(runtime.publishing_policy.authoritative, false);
    assert.equal(runtime.enabled, true);
  });

  it("resolves advertised plugin module exports", async () => {
    const runtime = developmentalEditorRuntimeDefinition();
    const refs = collectAdvertisedModuleRefs(runtime);
    assert.ok(refs.some((ref) => ref.logicalId === "validation:developmental_editor_review"));
    assert.ok(refs.some((ref) => ref.logicalId === "repair:developmental_editor_review"));
    assert.ok(refs.some((ref) => ref.logicalId === "normalization:developmental_editor_review"));
    const verified = await verifyAdvertisedModuleRefs(runtime);
    assert.equal(verified.ok, true, verified.ok ? "" : verified.failures.map((f) => f.reason).join("; "));
  });

  it("validates and normalizes a fixture review", () => {
    const definitionHash = developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;
    const review = buildValidDevelopmentalEditorReview({ definition_hash: definitionHash });
    const normalized = normalizeDevelopmentalEditorReview(review);
    const validation = validateDevelopmentalEditorReview(normalized, {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(validation.ok, true, validation.errors.join("; "));
    assert.equal(normalized.authoritative, false);
    assert.equal(normalized.findings[0]?.priority_rank, 1);
  });

  it("rejects commercial / ungrounded draft output", () => {
    const result = validateDevelopmentalEditorReview(buildInvalidDevelopmentalEditorReview());
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) => /letter grade|acquisition|manuscript_evidence|success_criterion/i.test(error)));
  });

  it("normalizes and validates object manuscript_evidence without throwing", () => {
    const definitionHash = developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;
    const base = buildValidDevelopmentalEditorReview({ definition_hash: definitionHash });
    const dirty = {
      ...base,
      findings: [
        {
          ...base.findings[0]!,
          // Production regression: model returned a single evidence object, not an array.
          manuscript_evidence: {
            excerpt: "Mara checked the ferry schedule twice.",
            locator: "Ch 1",
          } as never,
        },
      ],
    };
    const normalized = normalizeDevelopmentalEditorReview(dirty);
    assert.ok(Array.isArray(normalized.findings[0]?.manuscript_evidence));
    assert.equal(normalized.findings[0]?.manuscript_evidence.length, 1);
    const validation = validateDevelopmentalEditorReview(normalized, {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(validation.ok, true, validation.errors.join("; "));
  });

  it("allows ordinary revision-pass language without treating it as acquisition", () => {
    const definitionHash = developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;
    const review = buildValidDevelopmentalEditorReview({
      definition_hash: definitionHash,
      summary: "On the next revision pass, tighten causal pressure after the ferry.",
      findings: [
        {
          ...buildValidDevelopmentalEditorReview().findings[0]!,
          observation: "The middle needs another revision pass for causality.",
          recommendation: "Use the next revision pass to force worse choices.",
        },
      ],
    });
    const result = validateDevelopmentalEditorReview(normalizeDevelopmentalEditorReview(review), {
      expectedDefinitionHash: definitionHash,
    });
    assert.equal(result.ok, true, result.errors.join("; "));
  });

  it("repairs trim/id issues deterministically and rejects unsafe output", () => {
    const definitionHash = developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;
    const dirty = buildValidDevelopmentalEditorReview({
      definition_hash: definitionHash,
      summary: "  Needs structural pressure.  ",
      findings: [
        {
          ...buildValidDevelopmentalEditorReview().findings[0]!,
          finding_id: "  ",
          title: "  Middle loses causal pressure  ",
        },
      ],
    });
    const repaired = repairDevelopmentalEditorReview(dirty, { expectedDefinitionHash: definitionHash });
    assert.equal(repaired.decision, "deterministic_cleanup_allowed");
    assert.equal(repaired.validation.ok, true);
    assert.ok(repaired.review.findings[0]?.finding_id.trim());

    assert.equal(
      classifyDevelopmentalEditorRepairNeed(buildInvalidDevelopmentalEditorReview()),
      "reject_output",
    );
  });

  it("publishes an in-memory non-authoritative draft from the handoff brief", () => {
    const review = buildDevelopmentalEditorReviewFromBrief({
      brief: FIXTURE_HANDOFF_BRIEF,
      manuscript_id: FIXTURE_MANUSCRIPT_ID,
      manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
      content_hash: FIXTURE_CONTENT_HASH,
    });
    const published = publishDevelopmentalEditorReviewDraft(review);
    assert.equal(published.ok, true);
    if (!published.ok) return;
    assert.equal(published.authoritative, false);
    assert.equal(published.rpc_name, "publish_developmental_editor_review_draft");
    assert.equal(published.review.findings.length, 2);
    assert.equal(published.review.intake_brief_entry_count, 2);
    assert.equal(published.review.provenance.source, "literary_agent_handoff");
  });

  it("rejects draft publish when definition_hash does not match the runtime pin", () => {
    const expected = developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;
    const mismatched = buildValidDevelopmentalEditorReview({
      definition_hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      provenance: {
        ...buildValidDevelopmentalEditorReview().provenance,
        definition_hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      },
    });
    const published = publishDevelopmentalEditorReviewDraft(mismatched, {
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
