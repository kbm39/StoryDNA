import JSZip from "jszip";
import { paragraphRuns, renderEditedRuns, type EditPiece } from "@/lib/docx-runs.ts";
import { editAlreadyInDraft } from "@/lib/edit-choices/recommended.ts";

/**
 * Write author-chosen edits into a .docx as Word tracked changes
 * (<w:del>/<w:ins>), so the author accepts or rejects each one in Word.
 * Constitution Amendment 004: proposals stay proposals until the author acts.
 *
 * The stored manuscript is never modified; callers return the result as a
 * download.
 */

export interface TrackedEdit {
  id: string;
  /** Exact manuscript text to replace (BEFORE). */
  before: string;
  /** Replacement text (AFTER). Empty string means a cut. */
  after: string;
}

export interface TrackedEditOptions {
  author?: string;
  /** ISO timestamp stamped on each revision. */
  date?: string;
  /**
   * "tracked" (default) writes Word revisions the author can review.
   * "accepted" writes the replacement text directly, as if every revision
   * had been accepted, for saving a clean new draft.
   */
  mode?: "tracked" | "accepted";
}

export interface TrackedEditResult {
  applied: TrackedEdit[];
  failed: TrackedEdit[];
  /**
   * Edits whose added words are already in the document (an earlier round
   * applied them). Writing them again would repeat those words, so they are
   * skipped.
   */
  alreadyApplied: TrackedEdit[];
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Fold typographic quotes so a straight-quoted excerpt still finds curly text. */
function foldChar(c: string): string {
  if (c === "‘" || c === "’" || c === "‛") return "'";
  if (c === "“" || c === "”" || c === "‟") return '"';
  if (c === " ") return " ";
  return c;
}

/**
 * Find `needle` in `hay`, ignoring quote style and runs of whitespace.
 * Returns [start, end) offsets in `hay`, or null.
 */
export function findFlexible(
  hay: string,
  needle: string,
  from = 0,
): [number, number] | null {
  const n = needle.trim();
  if (!n) return null;
  const tokens = n.split(/\s+/).map((t) => [...t].map(foldChar).join(""));
  for (let start = from; start < hay.length; start++) {
    let i = start;
    let ok = true;
    for (let t = 0; t < tokens.length && ok; t++) {
      if (t > 0) {
        if (i >= hay.length || !/\s/.test(hay[i]!)) {
          ok = false;
          break;
        }
        while (i < hay.length && /\s/.test(hay[i]!)) i++;
      }
      const tok = tokens[t]!;
      for (let k = 0; k < tok.length; k++) {
        if (i >= hay.length || foldChar(hay[i]!) !== tok[k]) {
          ok = false;
          break;
        }
        i++;
      }
    }
    if (ok) return [start, i];
  }
  return null;
}

interface Para {
  start: number;
  end: number;
  xml: string;
  text: string;
  rPr: string;
}

function paragraphs(xml: string): Para[] {
  const out: Para[] = [];
  const re = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const block = m[0];
    let text = "";
    const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let t: RegExpExecArray | null;
    while ((t = tRe.exec(block)) !== null) {
      if (t[1] !== undefined) text += decodeXml(t[1]);
      else text += t[0] === "<w:tab/>" ? "\t" : "\n";
    }
    // Formatting of the paragraph's first run only (never borrow a later run's italics).
    const firstRun = block.match(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/);
    const rPr = firstRun?.[1]?.match(/^\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/)?.[1] ?? "";
    out.push({ start: m.index, end: m.index + block.length, xml: block, text, rPr });
  }
  return out;
}

/**
 * Apply edits to document.xml text. Each edit claims the first non-overlapping
 * match in document order. Matched paragraphs are rebuilt with the first run's
 * formatting; untouched paragraphs stay byte-identical.
 */
export function applyTrackedEditsToXml(
  xml: string,
  edits: readonly TrackedEdit[],
  options: TrackedEditOptions = {},
): { xml: string } & TrackedEditResult {
  const author = escapeXml(options.author ?? "StoryDNA");
  const date = options.date ?? new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const paras = paragraphs(xml);
  const claims = new Map<number, Array<{ s: number; e: number; edit: TrackedEdit }>>();
  const applied: TrackedEdit[] = [];
  const failed: TrackedEdit[] = [];
  const alreadyApplied: TrackedEdit[] = [];
  const docText = paras.map((p) => p.text).join("\n");

  for (const edit of edits) {
    if (!edit.before.trim() || edit.before.trim() === edit.after.trim()) {
      failed.push(edit);
      continue;
    }
    if (editAlreadyInDraft(edit.before, edit.after, docText)) {
      alreadyApplied.push(edit);
      continue;
    }
    let placed = false;
    for (let p = 0; p < paras.length && !placed; p++) {
      const existing = claims.get(p) ?? [];
      let from = 0;
      let hit: [number, number] | null;
      while ((hit = findFlexible(paras[p]!.text, edit.before, from)) !== null) {
        const [s, e] = hit;
        if (existing.every((c) => e <= c.s || s >= c.e)) {
          existing.push({ s, e, edit });
          claims.set(p, existing);
          placed = true;
          break;
        }
        from = s + 1;
      }
    }
    (placed ? applied : failed).push(edit);
  }

  let id = 9000;
  let out = "";
  let cursor = 0;
  paras.forEach((para, p) => {
    const list = claims.get(p);
    if (!list) return;
    list.sort((a, b) => a.s - b.s);
    const openTag = para.xml.match(/^<w:p\b[^>]*>/)![0];
    const pPr = (para.xml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [""])[0];
    // Rebuild run by run so italics and other formatting inside the paragraph survive.
    const pieces: EditPiece[] = [];
    let pos = 0;
    for (const c of list) {
      if (c.s > pos) pieces.push({ kind: "equal", text: para.text.slice(pos, c.s) });
      pieces.push({ kind: "delete", text: para.text.slice(c.s, c.e) });
      if (c.edit.after) pieces.push({ kind: "insert", text: c.edit.after });
      pos = c.e;
    }
    if (pos < para.text.length) pieces.push({ kind: "equal", text: para.text.slice(pos) });
    const body = renderEditedRuns(paragraphRuns(para.xml), pieces, {
      mode: options.mode === "accepted" ? "accepted" : "tracked",
      attrs: () => `w:id="${id++}" w:author="${author}" w:date="${date}"`,
    });
    out += xml.slice(cursor, para.start) + `${openTag}${pPr}${body}</w:p>`;
    cursor = para.end;
  });
  out += xml.slice(cursor);
  return { xml: out, applied, failed, alreadyApplied };
}

export async function applyTrackedEditsToDocx(
  input: Buffer,
  edits: readonly TrackedEdit[],
  options: TrackedEditOptions = {},
): Promise<{ buffer: Buffer } & TrackedEditResult> {
  const zip = await JSZip.loadAsync(input);
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new Error("Not a valid .docx (missing word/document.xml).");
  const result = applyTrackedEditsToXml(await docFile.async("string"), edits, options);
  zip.file("word/document.xml", result.xml);
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  return { buffer, applied: result.applied, failed: result.failed, alreadyApplied: result.alreadyApplied };
}
