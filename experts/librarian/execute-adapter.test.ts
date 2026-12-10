import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import {
  LIBRARIAN_WORKFLOW_PHASES,
  LIBRARIAN_WORKFLOW_TYPE,
} from "@/lib/execute-expert/types.ts";
import {
  getLiveProviderInvocationCount,
  resetLiveProviderInvocationCountForTests,
} from "@/lib/execute-expert/dry-run-guard.ts";
import { LIBRARIAN_VERSION } from "./contracts.ts";
import {
  assertLibrarianCertifiedSelectable,
  createLibrarianExecuteAdapter,
} from "./execute-adapter.ts";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
} from "./fixtures.ts";

const EXPERT_VERSION_ID = "c3d4e5f6-a7b8-9012-cdef-123456789012";

describe("Librarian Execute Expert adapter", () => {
  it("is certified / selectable with live Execute Expert support", () => {
    assert.doesNotThrow(() => assertLibrarianCertifiedSelectable());
    const adapter = createLibrarianExecuteAdapter();
    assert.equal(adapter.supports_live, true);
    assert.equal(adapter.supports_dry_run, true);
    assert.deepEqual(adapter.phases, [...LIBRARIAN_WORKFLOW_PHASES]);
  });

  it("dry-runs from a fixture review and returns a non-authoritative published draft", async () => {
    resetLiveProviderInvocationCountForTests();
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "sk-test-present-but-unused";
    try {
      const phases: string[] = [];
      const result = await executeExpert(
        {
          expert_key: "librarian",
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
      assert.equal(result.workflow_type, LIBRARIAN_WORKFLOW_TYPE);
      assert.equal(result.expert_version, LIBRARIAN_VERSION);
      assert.deepEqual(result.phases, [...LIBRARIAN_WORKFLOW_PHASES]);
      assert.deepEqual(phases, [...LIBRARIAN_WORKFLOW_PHASES]);
      assert.equal(result.cost.total_cost_usd, 0);
      assert.equal(result.provenance.provider, "none");
      assert.equal(getLiveProviderInvocationCount(), 0);
      assert.ok(result.read_model);
      assert.equal(result.read_model?.expert_key, "librarian");
      if (result.read_model?.expert_key === "librarian") {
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

  it("requires manuscript_text for live Librarian execution", async () => {
    const result = await executeExpert({
      expert_key: "librarian",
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
