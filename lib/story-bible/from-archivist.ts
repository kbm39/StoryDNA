/**
 * Turn an Archivist review into proposed Story Bible entries.
 * Pure and deterministic. Every proposal carries the passages it came from,
 * and nothing becomes canon until the author confirms it.
 */

import type { BibleKind } from "./kinds.ts";

export interface ProposedEntry {
  kind: BibleKind;
  name: string;
  fields: Record<string, unknown>;
  evidence: Array<{ excerpt: string; locator?: string }>;
}

interface DeltaLike {
  entity?: { alias?: string; canonical_name?: string; entity_type?: string };
  entity_type?: string;
  fact_type?: string;
  proposed_fact_value?: Record<string, unknown>;
  source_location?: { locator?: string; narrative_time?: string | null };
  evidence?: Array<{ excerpt?: string; locator?: string }>;
}

interface FindingLike {
  explanation?: string;
  suggested_resolution?: string;
  subject_entity?: string;
  classification?: string;
  current_location?: { locator?: string };
  current_evidence?: Array<{ excerpt?: string; locator?: string }>;
  conflicting_evidence?: Array<{ excerpt?: string; locator?: string }>;
}

const ENTITY_TO_KIND: Record<string, BibleKind> = {
  person: "character",
  place: "location",
  organization: "organization",
  weapon: "equipment",
  vehicle: "equipment",
  object: "equipment",
  event: "timeline",
};

const FACT_LABEL: Record<string, string> = {
  age: "Age",
  appearance: "Appearance",
  injury: "Injury",
  alive_status: "Status",
  rank_title: "Rank or title",
  relationship: "Relationship",
  location: "Location",
  possession: "Possession",
  knowledge_state: "Knows",
  chronology: "When",
  travel: "Travel",
  presence: "Present at",
  other: "Note",
};

function valueText(value: Record<string, unknown> | undefined): string {
  if (!value) return "";
  const parts = Object.entries(value)
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => (k === "value" || k === "description" ? String(v) : `${k.replace(/_/g, " ")}: ${String(v)}`));
  return parts.join("; ");
}

function cleanEvidence(list: DeltaLike["evidence"]): ProposedEntry["evidence"] {
  return (list ?? [])
    .filter((e) => e && typeof e.excerpt === "string" && e.excerpt.trim())
    .map((e) => ({ excerpt: e.excerpt!.trim(), ...(e.locator ? { locator: e.locator } : {}) }));
}

function statusFromAlive(value: Record<string, unknown> | undefined): string | null {
  const t = valueText(value).toLowerCase();
  if (/\b(dead|deceased|killed|died)\b/.test(t)) return "Deceased";
  if (/\bmissing\b/.test(t)) return "Missing";
  if (/\b(prison|incarcerated|jail)\b/.test(t)) return "Incarcerated";
  if (/\balive\b/.test(t)) return "Alive";
  return null;
}

export function proposalsFromArchivistReview(
  review: { canon_delta?: unknown[]; findings?: unknown[] } | null | undefined,
  bookLabel: string,
): ProposedEntry[] {
  const byKey = new Map<string, ProposedEntry & { lines: string[] }>();

  for (const raw of review?.canon_delta ?? []) {
    const d = raw as DeltaLike;
    const entityType = d.entity_type ?? d.entity?.entity_type ?? "other";
    const kind = ENTITY_TO_KIND[entityType];
    if (!kind) continue;
    const name = (d.entity?.canonical_name || d.entity?.alias || "").trim();
    if (!name) continue;
    const key = `${kind}:${name.toLowerCase()}`;
    let entry = byKey.get(key);
    if (!entry) {
      entry = { kind, name, fields: { Books: [bookLabel] }, evidence: [], lines: [] };
      byKey.set(key, entry);
    }
    const label = FACT_LABEL[d.fact_type ?? "other"] ?? "Note";
    const text = valueText(d.proposed_fact_value);
    if (text) {
      const line = `${label}: ${text}`;
      if (!entry.lines.includes(line)) entry.lines.push(line);
    }
    if (d.fact_type === "alive_status") {
      const status = statusFromAlive(d.proposed_fact_value);
      if (status) entry.fields.Status = status;
    }
    if (kind === "timeline" && d.source_location?.narrative_time) {
      entry.fields.When = d.source_location.narrative_time;
    }
    for (const e of cleanEvidence(d.evidence)) {
      if (entry.evidence.length < 4 && !entry.evidence.some((x) => x.excerpt === e.excerpt)) {
        entry.evidence.push(e);
      }
    }
  }

  const proposals: ProposedEntry[] = [];
  for (const entry of byKey.values()) {
    const body = entry.lines.join("\n");
    const bodyField =
      entry.kind === "equipment" ? "Notes" : entry.kind === "timeline" ? "Details" : "Summary";
    if (entry.kind === "timeline") entry.fields.Period = bookLabel;
    proposals.push({
      kind: entry.kind,
      name: entry.name,
      fields: { ...entry.fields, [bodyField]: body },
      evidence: entry.evidence,
    });
  }

  for (const raw of review?.findings ?? []) {
    const f = raw as FindingLike;
    const detail = [f.explanation, f.suggested_resolution ? `Suggested resolution: ${f.suggested_resolution}` : ""]
      .filter(Boolean)
      .join("\n");
    if (!detail.trim()) continue;
    proposals.push({
      kind: "flag",
      name: (f.subject_entity || f.classification || "Continuity question").replace(/_/g, " "),
      fields: { Where: f.current_location?.locator ?? "", Detail: detail },
      evidence: [...cleanEvidence(f.current_evidence), ...cleanEvidence(f.conflicting_evidence)].slice(0, 4),
    });
  }

  return proposals;
}
