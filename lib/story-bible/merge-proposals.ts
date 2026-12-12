/**
 * Merge new Archivist proposals into the book's existing unreviewed ones, so
 * a person or place proposed by several chapter batches stays one entry.
 */

import type { ProposedEntry } from "./from-archivist.ts";

interface ExistingProposal {
  id: string;
  kind: string;
  name: string;
  fields: Record<string, unknown>;
  evidence: Array<{ excerpt: string; locator?: string }>;
}

const MAX_EVIDENCE = 6;

function key(kind: string, name: string): string {
  return `${kind}|${name.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function isEmpty(v: unknown): boolean {
  return v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);
}

/** Fill empty fields, join distinct text, union list fields. */
export function mergeFields(base: Record<string, unknown>, add: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(add)) {
    const cur = out[k];
    if (isEmpty(v)) continue;
    if (isEmpty(cur)) out[k] = v;
    else if (Array.isArray(cur) && Array.isArray(v)) out[k] = [...new Set([...cur, ...v])];
    else if (typeof cur === "string" && typeof v === "string" && !cur.includes(v.trim())) out[k] = `${cur} ${v.trim()}`.slice(0, 2000);
  }
  return out;
}

export function mergeProposals(
  existing: ExistingProposal[],
  incoming: ProposedEntry[],
): { updates: Array<{ id: string; fields: Record<string, unknown>; evidence: ExistingProposal["evidence"] }>; inserts: ProposedEntry[] } {
  const byKey = new Map(existing.map((e) => [key(e.kind, e.name), { ...e, evidence: [...(e.evidence ?? [])] }]));
  const touched = new Set<string>();
  const inserts = new Map<string, ProposedEntry>();

  for (const p of incoming) {
    const k = key(p.kind, p.name);
    const hit = byKey.get(k);
    if (hit) {
      hit.fields = mergeFields(hit.fields ?? {}, p.fields);
      const seen = new Set(hit.evidence.map((e) => e.excerpt));
      for (const e of p.evidence) if (!seen.has(e.excerpt) && hit.evidence.length < MAX_EVIDENCE) hit.evidence.push(e);
      touched.add(k);
      continue;
    }
    const pending = inserts.get(k);
    if (pending) {
      pending.fields = mergeFields(pending.fields, p.fields);
      pending.evidence = [...pending.evidence, ...p.evidence].slice(0, MAX_EVIDENCE);
    } else {
      inserts.set(k, { ...p, evidence: p.evidence.slice(0, MAX_EVIDENCE) });
    }
  }

  return {
    updates: [...touched].map((k) => {
      const e = byKey.get(k)!;
      return { id: e.id, fields: e.fields, evidence: e.evidence };
    }),
    inserts: [...inserts.values()],
  };
}
