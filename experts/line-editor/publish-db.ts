/**
 * Line Editor DB publish adapter.
 * Calls publish_line_editor_review_draft after in-memory validation.
 * Always non-authoritative; never writes accepted canon or commercial reviews.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { LineEditorReview, LineEditorValidationResult } from "./contracts.ts";
import { publishLineEditorReviewDraft } from "./publish-draft.ts";

export const LINE_EDITOR_DRAFT_PUBLISH_RPC = "publish_line_editor_review_draft" as const;

export interface LineEditorDbPublishArgs {
  review: LineEditorReview;
  workflowId: string;
  provider?: string | null;
  model?: string | null;
  metadata?: Record<string, unknown>;
  expectedDefinitionHash?: string;
  client: Pick<SupabaseClient, "rpc">;
}

export type LineEditorDbPublishResult =
  | {
      ok: true;
      authoritative: false;
      rpc_name: typeof LINE_EDITOR_DRAFT_PUBLISH_RPC;
      review: LineEditorReview;
      review_id: string;
      persisted: true;
    }
  | {
      ok: false;
      authoritative: false;
      rpc_name: typeof LINE_EDITOR_DRAFT_PUBLISH_RPC;
      code: "validation_failed" | "publish_failed";
      message: string;
      validation?: LineEditorValidationResult;
      review: LineEditorReview | null;
    };

export type PersistLineEditorDraftFn = (
  args: Omit<LineEditorDbPublishArgs, "client"> & {
    client?: Pick<SupabaseClient, "rpc">;
  },
) => Promise<LineEditorDbPublishResult>;

export async function publishLineEditorReviewDraftToDb(
  args: LineEditorDbPublishArgs,
): Promise<LineEditorDbPublishResult> {
  const prepared = publishLineEditorReviewDraft(args.review, {
    expectedDefinitionHash: args.expectedDefinitionHash,
  });
  if (!prepared.ok) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: LINE_EDITOR_DRAFT_PUBLISH_RPC,
      code: "validation_failed",
      message: prepared.validation.errors.join("; ") || "validation failed",
      validation: prepared.validation,
      review: args.review,
    };
  }

  const { data, error } = await args.client.rpc(LINE_EDITOR_DRAFT_PUBLISH_RPC, {
    p_manuscript_id: prepared.review.manuscript_id,
    p_manuscript_version_id: prepared.review.manuscript_version_id,
    p_content_hash: prepared.review.content_hash,
    p_workflow_id: args.workflowId,
    p_expert_version: prepared.review.expert_version,
    p_definition_hash: prepared.review.definition_hash,
    p_provider: args.provider ?? null,
    p_model: args.model ?? null,
    p_review: prepared.review,
    p_metadata: {
      ...(args.metadata ?? {}),
      authoritative: false,
      rpc_name: LINE_EDITOR_DRAFT_PUBLISH_RPC,
    },
  });

  if (error) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: LINE_EDITOR_DRAFT_PUBLISH_RPC,
      code: "publish_failed",
      message: error.message ?? "publish_line_editor_review_draft failed",
      review: prepared.review,
    };
  }

  const reviewId =
    data && typeof data === "object" && "review_id" in data
      ? String((data as { review_id: unknown }).review_id ?? "")
      : "";
  if (!reviewId) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: LINE_EDITOR_DRAFT_PUBLISH_RPC,
      code: "publish_failed",
      message: "publish_line_editor_review_draft returned no review_id",
      review: prepared.review,
    };
  }

  return {
    ok: true,
    authoritative: false,
    rpc_name: LINE_EDITOR_DRAFT_PUBLISH_RPC,
    review: prepared.review,
    review_id: reviewId,
    persisted: true,
  };
}

/** Default live persist path — loads service-role Supabase only when invoked. */
export async function defaultPersistLineEditorDraft(
  args: Omit<LineEditorDbPublishArgs, "client"> & {
    client?: Pick<SupabaseClient, "rpc">;
  },
): Promise<LineEditorDbPublishResult> {
  if (args.client) {
    return publishLineEditorReviewDraftToDb({ ...args, client: args.client });
  }
  const { getSupabaseAdmin } = await import("@/lib/supabase/server.ts");
  return publishLineEditorReviewDraftToDb({
    ...args,
    client: getSupabaseAdmin(),
  });
}
