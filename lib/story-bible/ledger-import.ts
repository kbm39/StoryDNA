/**
 * Import an author's Resolved-Decisions Ledger from a CSV export (Notion's
 * "Export > Markdown & CSV" on the ledger database, or any spreadsheet with the
 * same column names). Each settled row becomes a confirmed story bible entry of
 * kind "decision", which the Editor-in-Chief reads before ranking findings so a
 * settled call is not raised again as a new defect (Constitution Section 9).
 *
 * Pure: parsing and mapping only. The server action does the insert.
 */

export interface LedgerRow {
  name: string;
  fields: Record<string, string>;
}

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const COLUMN_ALIASES: Record<string, string[]> = {
  question: ["question", "name", "title", "issue"],
  decision: ["decision", "ruling", "resolution"],
  reasoning: ["reasoning", "reason", "why"],
  date: ["date decided", "date", "decided"],
  status: ["status"],
  scope: ["scope", "books", "book"],
  category: ["category"],
  anchor: ["anchor quote", "anchor", "quote"],
  version: ["manuscript version", "version"],
};

function findColumn(header: string[], key: string): number {
  const names = COLUMN_ALIASES[key] ?? [key];
  const lower = header.map((h) => h.trim().toLowerCase());
  for (const n of names) {
    const i = lower.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

function clean(t: string): string {
  return t.replace(/\s*[–—]\s*/g, ", ").replace(/\s+--\s+/g, ", ").replace(/\s+/g, " ").trim();
}

/**
 * Map CSV rows to decision entries. Rows whose Status is present and is not
 * "Settled" (for example Superseded, Proposed, Open) are skipped, as are rows
 * with no question or no decision. When scopeFilter is given, a row is kept
 * only if its Scope mentions one of the filter words (case-insensitive) or the
 * row has no scope at all.
 */
export function ledgerRowsFromCsv(
  csvText: string,
  opts: { scopeFilter?: string[] } = {},
): { rows: LedgerRow[]; skipped: number; error?: string } {
  const table = parseCsv(csvText);
  if (table.length < 2) return { rows: [], skipped: 0, error: "The file has no rows." };
  const header = table[0]!;
  const col = (k: string) => findColumn(header, k);
  const qi = col("question");
  const di = col("decision");
  if (qi < 0 || di < 0) {
    return { rows: [], skipped: 0, error: "The file needs a Question column and a Decision column." };
  }
  const get = (r: string[], k: string) => {
    const i = col(k);
    return i >= 0 ? clean(r[i] ?? "") : "";
  };
  const scopes = (opts.scopeFilter ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const rows: LedgerRow[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  for (const r of table.slice(1)) {
    const name = clean(r[qi] ?? "");
    const decision = clean(r[di] ?? "");
    const status = get(r, "status").toLowerCase();
    const scope = get(r, "scope");
    if (!name || !decision || (status && status !== "settled")) {
      skipped++;
      continue;
    }
    if (scopes.length && scope && !scopes.some((s) => scope.toLowerCase().includes(s))) {
      skipped++;
      continue;
    }
    const key = `${name.toLowerCase()}|${decision.toLowerCase()}`;
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    const reasoning = get(r, "reasoning");
    const fields: Record<string, string> = {
      Date: get(r, "date"),
      Detail: reasoning ? `${decision} Reasoning: ${reasoning}` : decision,
    };
    for (const [k, label] of [["scope", "Scope"], ["category", "Category"], ["anchor", "Anchor"], ["version", "Version"]] as const) {
      const v = get(r, k);
      if (v) fields[label] = v;
    }
    rows.push({ name: name.length > 300 ? `${name.slice(0, 297)}...` : name, fields });
  }
  return { rows, skipped };
}

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/**
 * The ledger as CSV with the same columns the importer reads, so it can be
 * opened in a spreadsheet, kept as a backup, or imported into Notion.
 */
export function ledgerCsv(entries: Array<{ name: string; fields: Record<string, unknown>; status?: string }>): string {
  const cols = ["Question", "Decision", "Date Decided", "Status", "Scope", "Category", "Anchor Quote", "Manuscript Version"];
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const lines = [cols.join(",")];
  for (const e of entries) {
    lines.push(
      [
        e.name,
        str(e.fields.Detail),
        str(e.fields.Date),
        e.status === "rejected" ? "Superseded" : "Settled",
        str(e.fields.Scope),
        str(e.fields.Category),
        str(e.fields.Anchor),
        str(e.fields.Version),
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
