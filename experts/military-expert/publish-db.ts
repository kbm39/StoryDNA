/**
 * Military Expert DB publish adapter.
 * Calls publish_military_expert_review_draft after in-memory validation.
 * Always non-authoritative; never writes accepted canon or commercial reviews.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MilitaryExpertReview, MilitaryExpertValidationResult } from "./contracts.ts";
import { publishMilitaryExpertReviewDraft } from "./publish-draft.ts";

export const MILITARY_EXPERT_DRAFT_PUBLISH_RPC = "publish_military_expert_review_draft" as const;

export interface MilitaryExpertDbPublishArgs {
  review: MilitaryExpertReview;
  workflowId: string;
  provider?: string | null;
  model?: string | null;
  metadata?: Record<string, unknown>;
  expectedDefinitionHash?: string;
  client: Pick<SupabaseClient, "rpc">;
}

export type MilitaryExpertDbPublishResult =
  | {
      ok: true;
      authoritative: false;
      rpc_name: typeof MILITARY_EXPERT_DRAFT_PUBLISH_RPC;
      review: MilitaryExpertReview;
      review_id: string;
      persisted: true;
    }
  | {
      ok: false;
      authoritative: false;
      rpc_name: typeof MILITARY_EXPERT_DRAFT_PUBLISH_RPC;
      code: "validation_failed" | "publish_failed";
      message: string;
      validation?: MilitaryExpertValidationResult;
      review: MilitaryExpertReview | null;
    };

export type PersistMilitaryExpertDraftFn = (
  args: Omit<MilitaryExpertDbPublishArgs, "client"> & {
    client?: Pick<SupabaseClient, "rpc">;
  },
) => Promise<MilitaryExpertDbPublishResult>;

export async function publishMilitaryExpertReviewDraftToDb(
  args: MilitaryExpertDbPublishArgs,
): Promise<MilitaryExpertDbPublishResult> {
  const prepared = publishMilitaryExpertReviewDraft(args.review, {
    expectedDefinitionHash: args.expectedDefinitionHash,
  });
  if (!prepared.ok) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: MILITARY_EXPERT_DRAFT_PUBLISH_RPC,
      code: "validation_failed",
      message: prepared.validation.errors.join("; ") || "validation failed",
      validation: prepared.validation,
      review: args.review,
    };
  }

  const { data, error } = await args.client.rpc(MILITARY_EXPERT_DRAFT_PUBLISH_RPC, {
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
      rpc_name: MILITARY_EXPERT_DRAFT_PUBLISH_RPC,
    },
  });

  if (error) {
    return {
      ok: false,
      authoritative: false,
      rpc_name: MILITARY_EXPERT_DRAFT_PUBLISH_RPC,
      code: "publish_failed",
      message: error.message ?? "publish_military_expert_review_draft failed",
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
      rpc_name: MILITARY_EXPERT_DRAFT_PUBLISH_RPC,
      code: "publish_failed",
      message: "publish_military_expert_review_draft returned no review_id",
      review: prepared.review,
    };
  }

  return {
    ok: true,
    authoritative: false,
    rpc_name: MILITARY_EXPERT_DRAFT_PUBLISH_RPC,
    review: prepared.review,
    review_id: reviewId,
    persisted: true,
  };
}

/** Default live persist path — loads service-role Supabase only when invoked. */
export async function defaultPersistMilitaryExpertDraft(
  args: Omit<MilitaryExpertDbPublishArgs, "client"> & {
    client?: Pick<SupabaseClient, "rpc">;
  },
): Promise<MilitaryExpertDbPublishResult> {
  if (args.client) {
    return publishMilitaryExpertReviewDraftToDb({ ...args, client: args.client });
  }
  const { getSupabaseAdmin } = await import("@/lib/supabase/server.ts");
  return publishMilitaryExpertReviewDraftToDb({
    ...args,
    client: getSupabaseAdmin(),
  });
}
