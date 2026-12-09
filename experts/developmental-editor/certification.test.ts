import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES,
  runDevelopmentalEditorDraftCertification,
} from "./certification.ts";

describe("Developmental Editor draft certification harness", () => {
  it("passes free gates while remaining draft_not_certified and Coming Soon", async () => {
    const report = await runDevelopmentalEditorDraftCertification();

    assert.equal(report.certification_status, "draft_not_certified");
    assert.equal(report.errors.length, 0, report.errors.join("; "));
    assert.equal(report.definition_validation_ok, true);
    assert.equal(report.runtime_validation_ok, true);
    assert.equal(report.module_refs_ok, true);
    assert.equal(report.valid_review_passes, true);
    assert.equal(report.invalid_review_fails_closed, true);
    assert.equal(report.normalization_deterministic, true);
    assert.equal(report.runtime_disabled, true);
    assert.equal(report.catalog_coming_soon, true);
    assert.equal(report.selection_disabled, true);
    assert.equal(report.excluded_from_production_bootstrap, true);
    assert.equal(report.mandatory_gates_passed, true);
    assert.equal(report.fixtures_evaluated, DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES.length);
    assert.deepEqual(
      report.gates.map((gate) => gate.gate),
      [...DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES],
    );
    assert.equal(report.literary_agent_runtime_hash_unchanged, true);
    assert.equal(report.literary_agent_constitution_hash_unchanged, true);
    assert.equal(report.literary_agent_registry_seed_hash_unchanged, true);
  });
});
