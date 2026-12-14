import assert from "node:assert/strict";
import { test } from "node:test";
import { alignSequences, compareDocumentXml, diffWords, parseParagraphs } from "./docx-compare.ts";
import { applyTrackedEditsToXml } from "./docx-track-changes.ts";

const wrap = (paras: string[]) =>
  `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${paras.join("")}<w:sectPr/></w:body></w:document>`;
const p = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

/** Paragraph texts after accepting (drop deletions) or rejecting (drop insertions) every change. */
function resolve(xml: string, how: "accept" | "reject"): string[] {
  const out: string[] = [];
  for (const q of parseParagraphs(xml)) {
    const pPr = q.xml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
    const markDeleted = /<w:del\b[^>]*\/>/.test(pPr);
    const markInserted = /<w:ins\b[^>]*\/>/.test(pPr);
    if (how === "accept" && markDeleted) continue;
    if (how === "reject" && markInserted) continue;
    const body =
      how === "accept"
        ? q.xml.replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>/g, "")
        : q.xml.replace(/<w:ins\b[^>]*>[\s\S]*?<\/w:ins>/g, "").replace(/w:delText/g, "w:t");
    out.push(parseParagraphs(body)[0]?.text ?? "");
  }
  return out;
}

test("word diff keeps deletions before insertions", () => {
  assert.deepEqual(diffWords("He was very tired.", "He was tired now."), [
    { kind: "equal", text: "He was " },
    { kind: "delete", text: "very " },
    { kind: "equal", text: "tired" },
    { kind: "insert", text: " now" },
    { kind: "equal", text: "." },
  ]);
});

test("alignment anchors on unique paragraphs in long documents", () => {
  const a = Array.from({ length: 900 }, (_, i) => `line ${i}`);
  const b = [...a];
  b[400] = "line 400 changed";
  b.splice(700, 0, "brand new line");
  b.splice(10, 1);
  const ops = alignSequences(a, b, (x) => x);
  assert.equal(ops.filter((o) => o.kind === "equal").length, 898);
  assert.equal(ops.filter((o) => o.kind === "delete").length, 2);
  assert.equal(ops.filter((o) => o.kind === "insert").length, 2);
});

test("redline accepts to the new draft and rejects to the old one", () => {
  const oldXml = wrap([
    p("Chapter One"),
    p("Cole stood. His knees ached. His body ached."),
    p("The kettle clicked off."),
    p("This paragraph goes away."),
    p("Ari waited by the glass."),
  ]);
  const newXml = wrap([
    p("Chapter One"),
    p("Cole stood. His knees ached."),
    p("The kettle clicked off."),
    p("Ari waited by the glass."),
    p("A new closing line."),
  ]);
  const r = compareDocumentXml(oldXml, newXml, "Galleywright", "2026-12-14T00:00:00Z");
  assert.equal(r.changedParagraphs, 1);
  assert.equal(r.deletedParagraphs, 1);
  assert.equal(r.insertedParagraphs, 1);
  assert.deepEqual(resolve(r.xml, "accept"), parseParagraphs(newXml).map((q) => q.text));
  assert.deepEqual(resolve(r.xml, "reject"), parseParagraphs(oldXml).map((q) => q.text));
  // Untouched paragraphs are copied byte for byte.
  assert.ok(r.xml.includes(p("The kettle clicked off.")));
});

test("italics survive in the redline and in a saved draft", () => {
  const italic = `<w:p><w:r><w:t xml:space="preserve">She whispered </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>Shirin-joon</w:t></w:r><w:r><w:t xml:space="preserve"> twice, very softly.</w:t></w:r></w:p>`;
  const oldXml = wrap([italic]);
  const saved = applyTrackedEditsToXml(oldXml, [{ id: "x", before: "twice, very softly", after: "twice" }], { mode: "accepted" });
  assert.match(saved.xml, /<w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">Shirin-joon<\/w:t>/);
  const r = compareDocumentXml(oldXml, saved.xml);
  assert.match(r.xml, /<w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">Shirin-joon<\/w:t>/);
  assert.match(r.xml, /<w:del [^>]*><w:r><w:delText xml:space="preserve">, very softly<\/w:delText>/);
  assert.deepEqual(resolve(r.xml, "accept"), ["She whispered Shirin-joon twice."]);
});

test("identical drafts produce no changes", () => {
  const xml = wrap([p("One."), p(""), p("Two.")]);
  const r = compareDocumentXml(xml, xml);
  assert.equal(r.changedParagraphs + r.insertedParagraphs + r.deletedParagraphs, 0);
  assert.equal(r.xml, xml);
});
