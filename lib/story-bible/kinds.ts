/**
 * Story Bible sections, in the founder's series-bible order and with the same
 * fields as his Notion bibles (JTHE Series Bible, Hold Fast Series Bible).
 */

export const BIBLE_KINDS = [
  "book",
  "character",
  "location",
  "organization",
  "equipment",
  "timeline",
  "theme",
  "rule",
  "decision",
  "flag",
] as const;

export type BibleKind = (typeof BIBLE_KINDS)[number];

export interface KindSpec {
  kind: BibleKind;
  title: string;
  nameLabel: string;
  /** Field keys shown as columns, in order. "Books" is a list. */
  fields: string[];
  /** Field shown as the long text body. */
  bodyField: string | null;
}

export const KIND_SPECS: KindSpec[] = [
  { kind: "book", title: "Books", nameLabel: "Title", fields: ["Number", "POV", "Epigraph"], bodyField: "Logline" },
  { kind: "character", title: "Characters", nameLabel: "Name", fields: ["Category", "Status", "Books"], bodyField: "Summary" },
  { kind: "location", title: "Locations", nameLabel: "Name", fields: ["Type", "Books"], bodyField: "Summary" },
  { kind: "organization", title: "Organizations", nameLabel: "Name", fields: ["Allegiance", "Books"], bodyField: "Summary" },
  { kind: "equipment", title: "Weapons and Equipment", nameLabel: "Item", fields: ["User", "Books"], bodyField: "Notes" },
  { kind: "timeline", title: "Timeline", nameLabel: "Event", fields: ["When", "Period"], bodyField: "Details" },
  { kind: "theme", title: "Themes and Through-Lines", nameLabel: "Theme", fields: ["Books"], bodyField: "Summary" },
  { kind: "rule", title: "Canon and Style Rules", nameLabel: "Rule", fields: ["Category"], bodyField: "Detail" },
  { kind: "decision", title: "Resolved-Decisions Ledger", nameLabel: "Decision", fields: ["Date"], bodyField: "Detail" },
  { kind: "flag", title: "Continuity flags found by the Archivist", nameLabel: "Flag", fields: ["Where"], bodyField: "Detail" },
];

export function kindSpec(kind: BibleKind): KindSpec {
  return KIND_SPECS.find((k) => k.kind === kind)!;
}

export interface BibleEntry {
  id: string;
  kind: BibleKind;
  name: string;
  fields: Record<string, unknown>;
  status: "confirmed" | "proposed" | "rejected";
  source: "author" | "notion_import" | "archivist";
  evidence: Array<{ excerpt: string; locator?: string }>;
  sort_order: number | null;
  /** Bible audit result; null until checked (migration 0053). */
  verification?: "supported" | "partly" | "contradicted" | "not_found" | "author_decision" | null;
  verification_quote?: string | null;
  verification_source?: string | null;
  verification_why?: string | null;
  verified_at?: string | null;
}

export function fieldText(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (value == null) return "";
  return String(value);
}
