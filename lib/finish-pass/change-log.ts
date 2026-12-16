/**
 * Finishing a pass: the change log, the version name and the checks that run
 * when the author's chosen edits are saved as a new version. Modelled on the
 * hand-made logs ("Price of Redemption REVISED-29 change log") the author
 * already keeps. Pure.
 */

export interface AppliedChange {
  expert: string;
  findingTitle: string | null;
  chapter: string | null;
  before: string;
  after: string;
  /** Paragraph number in the base version, 1-based, or null. */
  paragraph: number | null;
}

export interface DecidedNoChange {
  expert: string;
  findingTitle: string | null;
  decision: string;
  note: string | null;
}

export interface PassChecks {
  paragraphsBefore: number;
  paragraphsAfter: number;
  wordsBefore: number;
  wordsAfter: number;
  /** Em and en dashes in the new version. */
  dashCount: number;
  /** Sample places where a dash appears, for the author to look at. */
  dashSamples: string[];
  failed: Array<{ findingTitle: string | null; before: string }>;
}

export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function norm(t: string): string {
  return t
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function paragraphNumber(paras: string[], passage: string): number | null {
  const q = norm(passage).slice(0, 120);
  if (q.length < 6) return null;
  for (let i = 0; i < paras.length; i++) if (norm(paras[i]!).includes(q)) return i + 1;
  return null;
}

export function countWords(text: string): number {
  return (text.match(/\S+/g) ?? []).length;
}

export function dashReport(text: string, maxSamples = 5): { count: number; samples: string[] } {
  const samples: string[] = [];
  let count = 0;
  for (const m of text.matchAll(/[–—]/g)) {
    count++;
    if (samples.length < maxSamples) {
      const at = m.index ?? 0;
      samples.push(text.slice(Math.max(0, at - 40), at + 40).replace(/\s+/g, " ").trim());
    }
  }
  return { count, samples };
}

/**
 * The next version's file name. A book already named "..._REVISED-28" becomes
 * "..._REVISED-29"; any other name gets "_REVISED-<versionNumber>".
 */
export function nextRevisedName(baseName: string, versionNumber: number): string {
  const m = baseName.match(/^(.*?)[_\s-]*REVISED[_\s-]*(\d+)(.*)$/i);
  if (m) return `${m[1]}_REVISED-${Number(m[2]) + 1}`;
  const clean = baseName.replace(/\s*\(Galleywright v\d+\)\s*$/i, "").trim();
  return `${clean.replace(/\s+/g, "_")}_REVISED-${versionNumber}`;
}

/** "Generated: December 15, 2026, 10:45 PM PT" in Pacific time. */
export function pacificTimestamp(d: Date): string {
  const date = d.toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "long", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
  return `Generated: ${date}, ${time} PT`;
}

function clip(t: string, n = 400): string {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 3)}...` : s;
}

export function buildChangeLog(args: {
  newName: string;
  baseName: string;
  generated: string;
  applied: AppliedChange[];
  decidedNoChange: DecidedNoChange[];
  checks: PassChecks;
}): string {
  const out: string[] = [];
  out.push(`${args.newName.replace(/_/g, " ")} change log`);
  out.push(args.generated);
  out.push(`Base: ${args.baseName}`);
  out.push("");
  if (args.applied.length === 0) out.push("No text changes.");
  args.applied.forEach((c, i) => {
    const where = [c.chapter, c.paragraph ? `¶${c.paragraph}` : null].filter(Boolean).join(", ");
    const what = c.after.trim()
      ? `"${clip(c.before)}" becomes "${clip(c.after)}"`
      : `cut "${clip(c.before)}"`;
    out.push(`${i + 1}. ${c.findingTitle ? `${clip(c.findingTitle, 160)} ` : ""}(${c.expert}${where ? `, ${where}` : ""}): ${what}.`);
  });
  if (args.decidedNoChange.length) {
    out.push("");
    out.push("Decided with no change to the text:");
    for (const d of args.decidedNoChange) {
      out.push(`- ${clip(d.findingTitle ?? "a finding", 160)} (${d.expert}): ${d.decision}${d.note ? `. ${clip(d.note, 240)}` : ""}`);
    }
  }
  const c = args.checks;
  out.push("");
  out.push(`Paragraph count ${c.paragraphsBefore} to ${c.paragraphsAfter}. Words ${c.wordsBefore} to ${c.wordsAfter}.`);
  out.push(c.dashCount === 0 ? "Zero em or en dashes." : `${c.dashCount} em or en dashes found; first: ${c.dashSamples.map((s) => `"${s}"`).join("; ")}.`);
  if (c.failed.length) {
    out.push(`${c.failed.length} chosen edits were not applied because their passage was not found word for word:`);
    for (const f of c.failed) out.push(`- ${clip(f.findingTitle ?? "a finding", 160)}: "${clip(f.before, 160)}"`);
  } else {
    out.push("Every chosen edit was found and applied.");
  }
  return out.join("\n") + "\n";
}
