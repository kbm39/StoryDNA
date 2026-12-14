/**
 * Rebuild a Word paragraph after an edit while keeping each run's formatting.
 * A run is a stretch of text with one formatting (italic, bold, font). The
 * edit is described as pieces over the paragraph's original text: equal and
 * delete pieces consume original text, insert pieces add new text. Kept and
 * deleted text keep the formatting of the run they came from; inserted text
 * takes the formatting of the text it replaces, or else of the text before it.
 */

export interface Run {
  rPr: string;
  text: string;
}

export type EditPiece = { kind: "equal" | "delete" | "insert"; text: string };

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

/** The paragraph's runs in order, with their formatting and text. */
export function paragraphRuns(paraXml: string): Run[] {
  const runs: Run[] = [];
  const re = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(paraXml)) !== null) {
    const inner = m[1]!;
    const rPr = inner.match(/^\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/)?.[1] ?? "";
    let text = "";
    const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let t: RegExpExecArray | null;
    while ((t = tRe.exec(inner)) !== null) {
      if (t[1] !== undefined) text += decodeXml(t[1]);
      else text += t[0] === "<w:tab/>" ? "\t" : "\n";
    }
    if (text) runs.push({ rPr, text });
  }
  return runs;
}

export function runXml(text: string, rPr: string, tag: "w:t" | "w:delText" = "w:t"): string {
  if (!text) return "";
  const lines = text.split("\n").map((line) =>
    line
      .split("\t")
      .map((x) => (x ? `<${tag} xml:space="preserve">${escapeXml(x)}</${tag}>` : ""))
      .join("<w:tab/>"),
  );
  return `<w:r>${rPr}${lines.join("<w:br/>")}</w:r>`;
}

export interface RenderOptions {
  /** "tracked" shows deletions and insertions as Word tracked changes; "accepted" writes the result only. */
  mode: "tracked" | "accepted";
  /** Returns the attributes for one tracked change: id, author and date. */
  attrs?: () => string;
}

/**
 * Render a paragraph body (runs only, no w:p or w:pPr) from its original runs
 * and the edit pieces. The pieces' equal and delete text must add up to the
 * runs' text; if it does not, the runs' formatting cannot be mapped and the
 * first run's formatting is used throughout.
 */
export function renderEditedRuns(runs: Run[], pieces: EditPiece[], options: RenderOptions): string {
  const original = runs.map((r) => r.text).join("");
  const consumed = pieces.filter((p) => p.kind !== "insert").map((p) => p.text).join("");
  const fallback = runs[0]?.rPr ?? "";
  const attrs = options.attrs ?? (() => "");
  if (consumed !== original) {
    return pieces
      .map((p) => {
        if (p.kind === "equal") return runXml(p.text, fallback);
        if (p.kind === "insert") return options.mode === "tracked" ? `<w:ins ${attrs()}>${runXml(p.text, fallback)}</w:ins>` : runXml(p.text, fallback);
        return options.mode === "tracked" ? `<w:del ${attrs()}>${runXml(p.text, fallback, "w:delText")}</w:del>` : "";
      })
      .join("");
  }

  // Formatting at each character of the original text.
  const fmt: string[] = [];
  for (const r of runs) for (let i = 0; i < r.text.length; i++) fmt.push(r.rPr);

  /** Emit original[from, to) split wherever the formatting changes. */
  const slices = (from: number, to: number): Array<{ text: string; rPr: string }> => {
    const out: Array<{ text: string; rPr: string }> = [];
    let s = from;
    while (s < to) {
      let e = s + 1;
      while (e < to && fmt[e] === fmt[s]) e++;
      out.push({ text: original.slice(s, e), rPr: fmt[s] ?? fallback });
      s = e;
    }
    return out;
  };

  let pos = 0;
  let body = "";
  for (let k = 0; k < pieces.length; k++) {
    const p = pieces[k]!;
    if (p.kind === "equal") {
      body += slices(pos, pos + p.text.length).map((x) => runXml(x.text, x.rPr)).join("");
      pos += p.text.length;
    } else if (p.kind === "delete") {
      if (options.mode === "tracked") {
        body += slices(pos, pos + p.text.length)
          .map((x) => `<w:del ${attrs()}>${runXml(x.text, x.rPr, "w:delText")}</w:del>`)
          .join("");
      }
      pos += p.text.length;
    } else {
      // Inserted text looks like what it replaces, or else like the text just before it.
      const prev = pieces[k - 1];
      const replacing = prev?.kind === "delete" ? pos - prev.text.length : -1;
      const rPr = (replacing >= 0 ? fmt[replacing] : undefined) ?? (pos > 0 ? fmt[pos - 1] : fmt[0]) ?? fallback;
      body += options.mode === "tracked" ? `<w:ins ${attrs()}>${runXml(p.text, rPr)}</w:ins>` : runXml(p.text, rPr);
    }
  }
  return body;
}
