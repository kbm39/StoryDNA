/**
 * Teleplay as a Word file in standard screenplay layout: Courier 12 point,
 * 1.5 inch left margin, 1 inch elsewhere, with the usual indents for
 * character names, parentheticals, dialogue and transitions.
 */

import { AlignmentType, Document, Packer, PageBreak, Paragraph, TextRun } from "docx";
import type { ScriptElement } from "./screen-adaptation.ts";

const INCH = 1440;
const FONT = "Courier New";
const SIZE = 24; // half-points

function run(text: string, opts: { underline?: boolean } = {}): TextRun {
  return new TextRun({ text, font: FONT, size: SIZE, ...(opts.underline ? { underline: {} } : {}) });
}

function para(e: ScriptElement): Paragraph {
  const before = 240;
  switch (e.type) {
    case "act":
      return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 480, after: 240 }, children: [run(e.text, { underline: true })] });
    case "end":
      return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 480 }, children: [run(e.text, { underline: true })] });
    case "scene":
      return new Paragraph({ spacing: { before: 480 }, keepNext: true, children: [run(e.text.toUpperCase())] });
    case "character":
      return new Paragraph({ spacing: { before }, indent: { left: 2.2 * INCH }, keepNext: true, children: [run(e.text)] });
    case "parenthetical":
      return new Paragraph({ indent: { left: 1.6 * INCH, right: 2.0 * INCH }, keepNext: true, children: [run(e.text)] });
    case "dialogue":
      return new Paragraph({ indent: { left: 1.0 * INCH, right: 1.5 * INCH }, children: [run(e.text)] });
    case "transition":
      return new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before }, children: [run(e.text)] });
    default:
      return new Paragraph({ spacing: { before }, children: [run(e.text)] });
  }
}

export async function teleplayDocx(elements: ScriptElement[], titleLines: string[]): Promise<Buffer> {
  const title: Paragraph[] = [
    new Paragraph({ spacing: { before: 3 * INCH }, children: [] }),
    ...titleLines.map(
      (t, i) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: i === 0 ? 0 : 240 }, children: [run(t)] }),
    ),
    new Paragraph({ children: [new PageBreak()] }),
  ];
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 8.5 * INCH, height: 11 * INCH },
            margin: { top: INCH, bottom: INCH, left: 1.5 * INCH, right: INCH },
          },
        },
        children: [...title, ...elements.map(para)],
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
