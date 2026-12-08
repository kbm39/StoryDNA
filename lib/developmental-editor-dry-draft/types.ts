import type { DevelopmentalBrief } from "@/experts/developmental-editor/contracts.ts";
import type { ProviderTokenUsage } from "@/lib/editorial-generation/literary-agent-cost.ts";

export const DEVELOPMENTAL_EDITOR_DRY_DRAFT_UI_BANNERS = [
  "NON-AUTHORITATIVE dry draft",
  "Not Execute Expert · not a catalog run · not persisted as a review",
] as const;

export type DevelopmentalEditorDryDraftUiErrorCode =
  | "dry_draft_ui_not_allowed"
  | "cross_site_forbidden"
  | "ack_required"
  | "malformed_request"
  | "api_key_missing"
  | "no_manuscript_text"
  | "no_intake_brief"
  | "chapter_headings_required"
  | "hard_cap_blocked"
  | "dry_draft_failed";

export interface DevelopmentalEditorDryDraftUiFailure {
  ok: false;
  error_code: DevelopmentalEditorDryDraftUiErrorCode;
  error_message: string;
}

export interface DevelopmentalEditorDryDraftUiSuccess {
  ok: true;
  banners: readonly string[];
  authoritative: false;
  status: "dry_draft_non_authoritative";
  manuscriptId: string;
  title: string;
  briefEntryCount: number;
  memoRecommendation: string | null;
  chapters: number;
  model: string;
  wordCount: number;
  hardCapUsd: number;
  costUsd: number | null;
  accruedUsd: number;
  usage: ProviderTokenUsage;
  draftChars: number | null;
  draftContent: string;
  draftPreview: string;
  artifactPath?: string;
  brief: DevelopmentalBrief;
}

export type DevelopmentalEditorDryDraftUiResult =
  | DevelopmentalEditorDryDraftUiSuccess
  | DevelopmentalEditorDryDraftUiFailure;
