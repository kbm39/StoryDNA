/**
 * Literary Agent → Developmental / Line Editor handoff payloads.
 * Routing / intake only — does not start Execute Expert (authors use Expert Team Execute panels).
 */

export const LITERARY_AGENT_HANDOFF_VERSION = "literary_agent_memo_handoff@v1" as const;

export type HandoffExpertKey = "developmental_editor" | "line_editor";

export type HandoffRetentionKey = "literary_agent";

export type HandoffTarget = HandoffExpertKey | HandoffRetentionKey | "unrouted";

export type LiteraryAgentIssueArea =
  | "opening"
  | "middle"
  | "ending"
  | "character"
  | "dialogue"
  | "pacing"
  | "prose"
  | "commercial"
  | "structure"
  | "other";

export interface HandoffIssueInput {
  id: string;
  text: string;
  area: string | null;
  severity: string | null;
  source_section: string | null;
  success_criterion?: string | null;
}

export interface HandoffCandidateInput {
  id: string;
  issue_id: string | null;
  type: string;
  original: string;
  revised: string;
  locator: string | null;
  reason: string | null;
}

export interface HandoffCandidateSummary {
  id: string;
  type: string;
  original: string;
  revised: string;
  locator: string | null;
  reason: string | null;
}

export interface RoutedHandoffItem {
  issue_id: string;
  text: string;
  area: string | null;
  severity: string | null;
  source_section: string | null;
  success_criterion: string | null;
  target: HandoffTarget;
  routing_basis: "issue_area" | "source_section" | "memo_section" | "default_unrouted";
  routing_reason: string;
  candidates: HandoffCandidateSummary[];
}

export interface ExpertHandoffPayload {
  expert_key: HandoffExpertKey;
  handoff_version: typeof LITERARY_AGENT_HANDOFF_VERSION;
  /** Certified experts are Execute-ready; intake is routed for Expert Team Execute panels. */
  execution_status: "ready_for_execute_expert";
  item_count: number;
  items: RoutedHandoffItem[];
  memo_section_excerpts: string[];
}

export interface RetainedByLiteraryAgentPayload {
  expert_key: "literary_agent";
  handoff_version: typeof LITERARY_AGENT_HANDOFF_VERSION;
  item_count: number;
  items: RoutedHandoffItem[];
  memo_section_excerpts: string[];
}

export interface LiteraryAgentHandoffPlan {
  handoff_version: typeof LITERARY_AGENT_HANDOFF_VERSION;
  memo_recommendation: string | null;
  developmental: ExpertHandoffPayload;
  line: ExpertHandoffPayload;
  retained_by_literary_agent: RetainedByLiteraryAgentPayload;
  unrouted: RoutedHandoffItem[];
  summary: {
    developmental_count: number;
    line_count: number;
    retained_count: number;
    unrouted_count: number;
    total_issues: number;
  };
}
