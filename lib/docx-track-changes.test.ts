import assert from "node:assert/strict";
import { test } from "node:test";
import { applyTrackedEditsToXml, findFlexible } from "./docx-track-changes.ts";

const doc = (paras: string[]) =>
  `<w:document><w:body>${paras.join("")}</w:body></w:document>`;
const para = (text: string, rPr = "<w:rPr><w:i/></w:rPr>") =>
  `<w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r>${rPr}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

test("findFlexible ignores quote style and whitespace runs", () => {
  const hay = "She said, “Run now,”  and left.";
  assert.deepEqual(findFlexible(hay, 'said, "Run now," and'), [4, 25]);
  assert.equal(findFlexible(hay, "walk now"), null);
});

test("replacement becomes a w:del plus w:ins inside the matched paragraph", () => {
  const xml = doc([para("Untouched."), para("Mara gripped the rail. She was terrified.")]);
  const r = applyTrackedEditsToXml(
    xml,
    [{ id: "a", before: "She was terrified.", after: "Her knuckles whitened." }],
    { author: "Kevin", date: "2026-12-10T00:00:00Z" },
  );
  assert.equal(r.applied.length, 1);
  assert.ok(r.xml.startsWith(`<w:document><w:body>${para("Untouched.")}`));
  assert.match(r.xml, /<w:del w:id="\d+" w:author="Kevin" w:date="2026-12-10T00:00:00Z"><w:r><w:rPr><w:i\/><\/w:rPr><w:delText xml:space="preserve">She was terrified\.<\/w:delText>/);
  assert.match(r.xml, /<w:ins [^>]*><w:r><w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">Her knuckles whitened\.<\/w:t>/);
  assert.match(r.xml, /<w:t xml:space="preserve">Mara gripped the rail\. <\/w:t>/);
  assert.match(r.xml, /<w:pPr><w:jc w:val="left"\/><\/w:pPr>/);
});

test("a cut produces only a deletion", () => {
  const r = applyTrackedEditsToXml(doc([para("Keep this. Cut this.")]), [
    { id: "c", before: " Cut this.", after: "" },
  ]);
  assert.equal(r.applied.length, 1);
  assert.ok(!r.xml.includes("<w:ins"));
  assert.ok(r.xml.includes("<w:delText"));
});

test("two edits in one paragraph both apply; overlap and missing text fail", () => {
  const r = applyTrackedEditsToXml(doc([para("One two three four.")]), [
    { id: "1", before: "One", after: "Uno" },
    { id: "2", before: "three", after: "tres" },
    { id: "3", before: "One two", after: "x" },
    { id: "4", before: "absent words", after: "y" },
  ]);
  assert.deepEqual(r.applied.map((e) => e.id), ["1", "2"]);
  assert.deepEqual(r.failed.map((e) => e.id), ["3", "4"]);
  assert.equal((r.xml.match(/<w:del /g) ?? []).length, 2);
});

test("text split across runs is still found and escaped on output", () => {
  const xml = doc([
    `<w:p><w:r><w:t>Tom &amp; </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>Jerry ran.</w:t></w:r></w:p>`,
  ]);
  const r = applyTrackedEditsToXml(xml, [{ id: "s", before: "Tom & Jerry", after: "Tom <and> Jerry" }]);
  assert.equal(r.applied.length, 1);
  // Deleted text keeps each run's own formatting; the bold run stays bold.
  assert.ok(r.xml.includes("Tom &amp; </w:delText>"));
  assert.match(r.xml, /<w:rPr><w:b\/><\/w:rPr><w:delText xml:space="preserve">Jerry<\/w:delText>/);
  assert.ok(r.xml.includes("Tom &lt;and&gt; Jerry</w:t>"));
  assert.match(r.xml, /<w:rPr><w:b\/><\/w:rPr><w:t xml:space="preserve"> ran\.<\/w:t>/);
});

test("formatting inside the paragraph survives an edit", () => {
  const xml = doc([
    `<w:p><w:r><w:t xml:space="preserve">Plain start. </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>Italic end.</w:t></w:r></w:p>`,
  ]);
  for (const mode of ["tracked", "accepted"] as const) {
    const r = applyTrackedEditsToXml(xml, [{ id: "f", before: "Plain start.", after: "New start." }], { mode });
    assert.equal(r.applied.length, 1);
    // The new words take the plain formatting of what they replace...
    assert.match(r.xml, /<w:r><w:t xml:space="preserve">New start\.<\/w:t><\/w:r>/);
    // ...and the untouched italic words stay italic.
    assert.match(r.xml, /<w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">Italic end\.<\/w:t>/);
  }
});

test("a word replaced inside italics stays italic", () => {
  const xml = doc([
    `<w:p><w:r><w:t xml:space="preserve">He said </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>shalom aleichem</w:t></w:r><w:r><w:t xml:space="preserve"> softly.</w:t></w:r></w:p>`,
  ]);
  const r = applyTrackedEditsToXml(xml, [{ id: "h", before: "aleichem", after: "alecheim" }], { mode: "accepted" });
  assert.match(r.xml, /<w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">alecheim<\/w:t>/);
  assert.match(r.xml, /<w:r><w:t xml:space="preserve"> softly\.<\/w:t><\/w:r>/);
});

test("accepted mode writes the new text with no revision marks", () => {
  const xml = doc([para("Mara gripped the rail. She was terrified.")]);
  const r = applyTrackedEditsToXml(xml, [
    { id: "a", before: "She was terrified.", after: "Her knuckles whitened." },
    { id: "b", before: "gripped", after: "" },
  ], { mode: "accepted" });
  assert.equal(r.applied.length, 2);
  assert.doesNotMatch(r.xml, /w:del|w:ins/);
  const text = [...r.xml.matchAll(/<w:t xml:space="preserve">([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
  assert.equal(text, "Mara  the rail. Her knuckles whitened.");
});

test("an added sentence already in the document is skipped, not written twice", () => {
  const r = applyTrackedEditsToXml(
    doc([para("We figure out what leverage we have. Men who take his money scare easier. And we pray.")]),
    [
      {
        id: "dup",
        before: "We figure out what leverage we have.",
        after: "We figure out what leverage we have. Men who take his money scare easier.",
      },
    ],
  );
  assert.equal(r.applied.length, 0);
  assert.equal(r.alreadyApplied.length, 1);
  assert.ok(!r.xml.includes("<w:ins"));
});
