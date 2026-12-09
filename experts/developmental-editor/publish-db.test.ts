import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FIXTURE_CONTENT_HASH,
  FIXTURE_MANUSCRIPT_ID,
  FIXTURE_MANUSCRIPT_VERSION_ID,
  buildValidDevelopmentalEditorReview,
} from "./fixtures.ts";
import {
  DEVELOPMENTAL_EDITOR_DRAFT_PUBLISH_RPC,
  publishDevelopmentalEditorReviewDraftToDb,
} from "./publish-db.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";

const WORKFLOW_ID = "11111111-2222-3333-4444-555555555555";
const REVIEW_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

function fakeClient(args?: {
  error?: { message: string } | null;
  data?: unknown;
  onRpc?: (name: string, payload: Record<string, unknown>) => void;
}) {
  return {
    async rpc(name: string, payload: Record<string, unknown>) {
      args?.onRpc?.(name, payload);
      return {
        data: args?.data ?? {
          review_id: REVIEW_ID,
          rpc_name: DEVELOPMENTAL_EDITOR_DRAFT_PUBLISH_RPC,
          authoritative: false,
        },
        error: args?.error ?? null,
      };
    },
  };
}

describe("Developmental Editor DB publish adapter", () => {
  it("calls publish_developmental_editor_review_draft with authoritative false", async () => {
    const calls: Array<{ name: string; payload: Record<string, unknown> }> = [];
    const review = buildValidDevelopmentalEditorReview({
      definition_hash: developmentalEditorRuntimeDefinition().runtime_versions.definition_hash,
      manuscript_id: FIXTURE_MANUSCRIPT_ID,
      manuscript_version_id: FIXTURE_MANUSCRIPT_VERSION_ID,
      content_hash: FIXTURE_CONTENT_HASH,
    });

    const result = await publishDevelopmentalEditorReviewDraftToDb({
      review,
      workflowId: WORKFLOW_ID,
      provider: "anthropic",
      model: "claude-test",
      client: fakeClient({
        onRpc: (name, payload) => calls.push({ name, payload }),
      }),
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.persisted, true);
    assert.equal(result.authoritative, false);
    assert.equal(result.review_id, REVIEW_ID);
    assert.equal(result.rpc_name, DEVELOPMENTAL_EDITOR_DRAFT_PUBLISH_RPC);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.name, DEVELOPMENTAL_EDITOR_DRAFT_PUBLISH_RPC);
    assert.equal(calls[0]?.payload.p_manuscript_id, FIXTURE_MANUSCRIPT_ID);
    assert.equal(
      (calls[0]?.payload.p_review as { authoritative?: boolean }).authoritative,
      false,
    );
  });

  it("fails closed on RPC error without claiming publish", async () => {
    const review = buildValidDevelopmentalEditorReview({
      definition_hash: developmentalEditorRuntimeDefinition().runtime_versions.definition_hash,
    });
    const result = await publishDevelopmentalEditorReviewDraftToDb({
      review,
      workflowId: WORKFLOW_ID,
      client: fakeClient({ error: { message: "AUTHORITATIVE_PUBLISH_FORBIDDEN" } }),
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, "publish_failed");
    assert.match(result.message, /AUTHORITATIVE_PUBLISH_FORBIDDEN/);
  });

  it("rejects invalid reviews before calling the RPC", async () => {
    let called = false;
    const review = buildValidDevelopmentalEditorReview({
      definition_hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    });
    const result = await publishDevelopmentalEditorReviewDraftToDb({
      review,
      workflowId: WORKFLOW_ID,
      expectedDefinitionHash:
        developmentalEditorRuntimeDefinition().runtime_versions.definition_hash,
      client: fakeClient({
        onRpc: () => {
          called = true;
        },
      }),
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, "validation_failed");
    assert.equal(called, false);
  });
});
