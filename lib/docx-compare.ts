/**
 * Compare two Word drafts and produce a redline: the earlier draft with every
 * difference shown as a tracked change (deleted text struck through, new text
 * inserted), so Word's Accept and Reject work on it.
 *
 * Paragraphs are aligned first (patience style: paragraphs that appear once in
 * both drafts anchor the alignment, gaps are aligned exactly), then each
 * changed paragraph is compared word by word. Untouched paragraphs stay
 * byte-identical to the earlier draft.
 */

import JSZip from "jszip";
import { paragraphRuns, renderEditedRuns, runXml, type EditPiece } from "@/lib/docx-runs.ts";

interface Para {
  start: number;
  end: number;
  xml: string;
  text: string;
  pPr: string;
  rPr: string;
  openTag: string;
}

const P_RE = /<w:p\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/w:p>)/g;

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function parseParagraphs(xml: string): Para[] {
  const out: Para[] = [];
  let m: RegExpExecArray | null;
  P_RE.lastIndex = 0;
  while ((m = P_RE.exec(xml)) !== null) {
    const block = m[0];
    const selfClosing = /^<w:p\b[^>]*\/>$/.test(block);
    let text = "";
    if (!selfClosing) {
      const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:t\b[^>]*\/>|<w:tab\/>|<w:br\/>/g;
      let t: RegExpExecArray | null;
      while ((t = tRe.exec(block)) !== null) {
        if (t[1] !== undefined) text += decodeXml(t[1]);
        else if (t[0] === "<w:tab/>") text += "\t";
        else if (t[0] === "<w:br/>") text += "\n";
      }
    }
    const firstRun = block.match(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/);
    out.push({
      start: m.index,
      end: m.index + block.length,
      xml: block,
      text,
      pPr: selfClosing ? "" : (block.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [""])[0],
      rPr: firstRun?.[1]?.match(/^\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/)?.[1] ?? "",
      openTag: selfClosing ? block.replace(/\/>$/, ">") : block.match(/^<w:p\b[^>]*>/)![0],
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sequence alignment

export type Op<T> = { kind: "equal"; a: T; b: T } | { kind: "delete"; a: T } | { kind: "insert"; b: T };

/** Exact LCS alignment for small sequences. */
function lcsAlign<T>(a: T[], b: T[], key: (x: T) => string): Op<T>[] {
  const n = a.length;
  const m = b.length;
  const ka = a.map(key);
  const kb = b.map(key);
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * (m + 1) + j] =
        ka[i] === kb[j] ? dp[(i + 1) * (m + 1) + j + 1]! + 1 : Math.max(dp[(i + 1) * (m + 1) + j]!, dp[i * (m + 1) + j + 1]!);
    }
  }
  const ops: Op<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (ka[i] === kb[j]) {
      ops.push({ kind: "equal", a: a[i]!, b: b[j]! });
      i++;
      j++;
    } else if (dp[(i + 1) * (m + 1) + j]! >= dp[i * (m + 1) + j + 1]!) ops.push({ kind: "delete", a: a[i++]! });
    else ops.push({ kind: "insert", b: b[j++]! });
  }
  while (i < n) ops.push({ kind: "delete", a: a[i++]! });
  while (j < m) ops.push({ kind: "insert", b: b[j++]! });
  return ops;
}

/** Align two long sequences: unique shared items anchor, gaps are aligned exactly when small. */
export function alignSequences<T>(a: T[], b: T[], key: (x: T) => string): Op<T>[] {
  if (a.length * b.length <= 250_000) return lcsAlign(a, b, key);
  const count = (xs: T[]) => {
    const m = new Map<string, number[]>();
    xs.forEach((x, i) => {
      const k = key(x);
      m.set(k, [...(m.get(k) ?? []), i]);
    });
    return m;
  };
  const ca = count(a);
  const cb = count(b);
  const pairs: Array<[number, number]> = [];
  for (const [k, ia] of ca) {
    const ib = cb.get(k);
    if (ia.length === 1 && ib?.length === 1) pairs.push([ia[0]!, ib[0]!]);
  }
  pairs.sort((x, y) => x[0] - y[0]);
  // Longest increasing subsequence on the second index.
  const tails: number[] = [];
  const prev = new Array<number>(pairs.length).fill(-1);
  pairs.forEach(([, j], idx) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]!]![1] < j) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[idx] = tails[lo - 1]!;
    tails[lo] = idx;
  });
  const anchors: Array<[number, number]> = [];
  for (let k = tails.length ? tails[tails.length - 1]! : -1; k >= 0; k = prev[k]!) anchors.push(pairs[k]!);
  anchors.reverse();

  const ops: Op<T>[] = [];
  let i = 0;
  let j = 0;
  const gap = (i2: number, j2: number) => {
    const ga = a.slice(i, i2);
    const gb = b.slice(j, j2);
    if (ga.length * gb.length <= 250_000) ops.push(...lcsAlign(ga, gb, key));
    else {
      ga.forEach((x) => ops.push({ kind: "delete", a: x }));
      gb.forEach((x) => ops.push({ kind: "insert", b: x }));
    }
  };
  for (const [ai, bj] of anchors) {
    gap(ai, bj);
    ops.push({ kind: "equal", a: a[ai]!, b: b[bj]! });
    i = ai + 1;
    j = bj + 1;
  }
  gap(a.length, b.length);
  return ops;
}

// ---------------------------------------------------------------------------
// Word-level changes inside a paragraph

export type Piece = EditPiece;

export function diffWords(before: string, after: string): Piece[] {
  // Words, spaces and punctuation are separate tokens, so "twice," and "twice" share the word.
  const tokens = (t: string) => t.match(/\s+|[\p{L}\p{N}'\u2019-]+|[^\s\p{L}\p{N}]/gu) ?? [];
  const ta = tokens(before);
  const tb = tokens(after);
  if (ta.length * tb.length > 400_000) {
    return [
      { kind: "delete", text: before },
      { kind: "insert", text: after },
    ];
  }
  const ops = lcsAlign(ta, tb, (x) => x);
  const pieces: Piece[] = [];
  const push = (kind: Piece["kind"], text: string) => {
    const last = pieces[pieces.length - 1];
    if (last && last.kind === kind) last.text += text;
    else pieces.push({ kind, text });
  };
  // Keep deletions before insertions inside each changed stretch, so Word shows "old new".
  let dels = "";
  let ins = "";
  const flush = () => {
    if (dels) push("delete", dels);
    if (ins) push("insert", ins);
    dels = "";
    ins = "";
  };
  for (const op of ops) {
    if (op.kind === "equal") {
      flush();
      push("equal", op.a);
    } else if (op.kind === "delete") dels += op.a;
    else ins += op.b;
  }
  flush();
  return pieces;
}

// ---------------------------------------------------------------------------
// Building the redline

/** Mark a paragraph's own mark (the end of paragraph) as inserted or deleted. */
function markParagraph(pPr: string, mark: string): string {
  if (!pPr) return `<w:pPr><w:rPr>${mark}</w:rPr></w:pPr>`;
  if (/<w:rPr>[\s\S]*?<\/w:rPr>\s*<\/w:pPr>$/.test(pPr)) return pPr.replace(/<w:rPr>/, `<w:rPr>${mark}`);
  return pPr.replace(/<\/w:pPr>$/, `<w:rPr>${mark}</w:rPr></w:pPr>`);
}

export interface CompareResult {
  xml: string;
  changedParagraphs: number;
  insertedParagraphs: number;
  deletedParagraphs: number;
}

/** Build the redline document.xml: the earlier draft with tracked changes to reach the later one. */
export function compareDocumentXml(oldXml: string, newXml: string, author = "Galleywright", date?: string): CompareResult {
  const stamp = escapeXml(author);
  const when = date ?? new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  let id = 20_000;
  const attrs = () => `w:id="${id++}" w:author="${stamp}" w:date="${when}"`;

  const oldParas = parseParagraphs(oldXml);
  const newParas = parseParagraphs(newXml);
  const ops = alignSequences(oldParas, newParas, (p) => p.text);

  const replacements = new Map<number, string>(); // old paragraph index -> new xml
  const insertsAfter = new Map<number, string[]>(); // old index (-1 = before first) -> xml
  const oldIndex = new Map(oldParas.map((p, i) => [p, i]));
  let changed = 0;
  let inserted = 0;
  let deleted = 0;

  const deletedXml = (p: Para) =>
    `${p.openTag}${markParagraph(p.pPr, `<w:del ${attrs()}/>`)}${renderEditedRuns(paragraphRuns(p.xml), [{ kind: "delete", text: p.text }], { mode: "tracked", attrs })}</w:p>`;
  const insertedXml = (p: Para) => {
    // A new paragraph keeps its own runs' formatting from the later draft.
    const runs = paragraphRuns(p.xml);
    const body = runs.map((r) => `<w:ins ${attrs()}>${runXml(r.text, r.rPr)}</w:ins>`).join("");
    return `<w:p>${markParagraph(p.pPr, `<w:ins ${attrs()}/>`)}${body}</w:p>`;
  };

  let lastOld = -1;
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k]!;
    if (op.kind === "equal") {
      lastOld = oldIndex.get(op.a)!;
      continue;
    }
    // Collect a run of deletes and inserts between equal paragraphs.
    const dels: Para[] = [];
    const ins: Para[] = [];
    while (k < ops.length && ops[k]!.kind !== "equal") {
      const o = ops[k]!;
      if (o.kind === "delete") dels.push(o.a);
      else if (o.kind === "insert") ins.push(o.b);
      k++;
    }
    k--;
    const pairs = Math.min(dels.length, ins.length);
    for (let x = 0; x < pairs; x++) {
      const before = dels[x]!;
      const after = ins[x]!;
      const pieces = diffWords(before.text, after.text);
      const body = renderEditedRuns(paragraphRuns(before.xml), pieces, { mode: "tracked", attrs });
      replacements.set(oldIndex.get(before)!, `${before.openTag}${before.pPr}${body}</w:p>`);
      changed++;
    }
    for (const p of dels.slice(pairs)) {
      replacements.set(oldIndex.get(p)!, deletedXml(p));
      deleted++;
    }
    const anchor = dels.length ? oldIndex.get(dels[dels.length - 1]!)! : lastOld;
    const extra = ins.slice(pairs).map(insertedXml);
    if (extra.length) {
      insertsAfter.set(anchor, [...(insertsAfter.get(anchor) ?? []), ...extra]);
      inserted += extra.length;
    }
    if (dels.length) lastOld = oldIndex.get(dels[dels.length - 1]!)!;
  }

  let out = "";
  let cursor = 0;
  const firstInserts = insertsAfter.get(-1);
  oldParas.forEach((p, i) => {
    out += oldXml.slice(cursor, p.start);
    if (i === 0 && firstInserts) out += firstInserts.join("");
    out += replacements.get(i) ?? p.xml;
    const after = insertsAfter.get(i);
    if (after) out += after.join("");
    cursor = p.end;
  });
  out += oldXml.slice(cursor);
  return { xml: out, changedParagraphs: changed, insertedParagraphs: inserted, deletedParagraphs: deleted };
}

export async function compareDocx(
  older: Buffer,
  newer: Buffer,
  author = "Galleywright",
): Promise<{ buffer: Buffer } & Omit<CompareResult, "xml">> {
  const zipOld = await JSZip.loadAsync(older);
  const zipNew = await JSZip.loadAsync(newer);
  const oldDoc = zipOld.file("word/document.xml");
  const newDoc = zipNew.file("word/document.xml");
  if (!oldDoc || !newDoc) throw new Error("Not a valid .docx (missing word/document.xml).");
  const result = compareDocumentXml(await oldDoc.async("string"), await newDoc.async("string"), author);
  zipOld.file("word/document.xml", result.xml);
  const buffer = await zipOld.generateAsync({ type: "nodebuffer" });
  const { xml: _xml, ...counts } = result;
  void _xml;
  return { buffer, ...counts };
}
