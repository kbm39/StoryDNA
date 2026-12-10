import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import {
  MILITARY_EXPERT_WORKFLOW_PHASES,
  MILITARY_EXPERT_WORKFLOW_TYPE,
} from "@/lib/execute-expert/types.ts";
import {
  getLiveProviderInvocationCount,
  resetLiveProviderInvocationCountForTests,
} from "@/lib/execute-expert/dry-run-guard.ts";
import { MILITARY_EXPERT_VERSION } from "./contracts.ts";
import {
  assertMilitaryExpertCertifiedSelectable,
  createMilitaryExpertExecuteAdapter,
} from "./execute-adapter.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
} from "./fixtures.ts";

const EXPERT_VERSION_ID = "b2c3d4e5-f6a7-8901-bcde-f12345678901";

describe("Military Expert Execute Expert adapter", () => {
  it("is certified / selectable with live Execute Expert support", () => {
    assert.doesNotThrow(() => assertMilitaryExpertCertifiedSelectable());
    const adapter = createMilitaryExpertExecuteAdapter();
    assert.equal(adapter.supports_live, true);
    assert.equal(adapter.supports_dry_run, true);
    assert.deepEqual(adapter.phases, [...MILITARY_EXPERT_WORKFLOW_PHASES]);
  });

  it("dry-runs from a fixture review and returns a non-authoritative published draft", async () => {
    resetLiveProviderInvocationCountForTests();
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present-but-unused";
    try {
      const phases: string[] = [];
      const result = await executeExpert(
        {
          expert_key: "military_expert",
          expert_version_id: EXPERT_VERSION_ID,
          manuscript_id: FIXTURE_MANUSCRIPT_ID,
          manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
          content_hash: FIXTURE_CONTENT_HASH,
          mode: "dry_run",
        },
        {
          onPhase: (phase) => {
            phases.push(phase);
          },
        },
      );

      assert.equal(result.ok, true);
      assert.equal(result.execution_mode, "dry_run");
      assert.equal(result.published, false);
      assert.equal(result.workflow_type, MILITARY_EXPERT_WORKFLOW_TYPE);
      assert.equal(result.expert_version, MILITARY_EXPERT_VERSION);
      assert.deepEqual(result.phases, [...MILITARY_EXPERT_WORKFLOW_PHASES]);
      assert.deepEqual(phases, [...MILITARY_EXPERT_WORKFLOW_PHASES]);
      assert.equal(result.cost.total_cost_usd, 0);
      assert.equal(result.provenance.provider, "none");
      assert.equal(getLiveProviderInvocationCount(), 0);
      assert.ok(result.read_model);
      assert.equal(result.read_model?.expert_key, "military_expert");
      if (result.read_model?.expert_key === "military_expert") {
        assert.equal(result.read_model.authoritative, false);
        assert.equal(result.read_model.published_draft, true);
        assert.equal(result.read_model.validation_ok, true);
        assert.ok(result.read_model.findings.length >= 1);
      }
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it("requires manuscript_text for live Military Expert execution", async () => {
    const result = await executeExpert({
      expert_key: "military_expert",
      expert_version_id: EXPERT_VERSION_ID,
      manuscript_id: FIXTURE_MANUSCRIPT_ID,
      manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
      content_hash: FIXTURE_CONTENT_HASH,
      mode: "live",
    });
    assert.equal(result.ok, false);
    assert.equal(result.error_code, "invalid_request");
    assert.equal(result.published, false);
  });
});
