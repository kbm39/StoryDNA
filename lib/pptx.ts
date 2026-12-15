import "server-only";
import PptxGenJS from "pptxgenjs";
import { parseSlides } from "./pptx-parse.ts";

const BG = "0E1320";
const PANEL = "161D2E";
const GOLD = "C9A96E";
const TEXT = "E9E6DF";
const MUTED = "9AA3B5";
const SERIF = "Georgia";
const SANS = "Calibri";

/**
 * A pitch deck as a 16:9 PowerPoint: a title slide, one slide per `##` heading
 * with its bullets, the author's speaker notes on each slide, and a footer with
 * the show title and slide number.
 */
export async function buildPitchDeckPptx(markdown: string, deckTitle: string): Promise<Buffer> {
  const slides = parseSlides(markdown);
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "WIDE", width: 13.33, height: 7.5 });
  pptx.layout = "WIDE";
  pptx.author = "Galleywright";
  pptx.title = deckTitle;

  const footer = (s: PptxGenJS.Slide, n: number) => {
    s.addShape(pptx.ShapeType.line, { x: 0.6, y: 6.85, w: 12.13, h: 0, line: { color: "2A3347", width: 0.75 } });
    s.addText(deckTitle, { x: 0.6, y: 6.9, w: 9, h: 0.35, fontSize: 10, color: MUTED, fontFace: SANS });
    s.addText(String(n), { x: 11.73, y: 6.9, w: 1, h: 0.35, fontSize: 10, color: MUTED, fontFace: SANS, align: "right" });
  };

  if (slides.length === 0) {
    const s = pptx.addSlide();
    s.background = { color: BG };
    s.addText(deckTitle, { x: 0.8, y: 2.8, w: 11.7, h: 1.5, fontSize: 44, color: TEXT, fontFace: SERIF, align: "center" });
  }

  slides.forEach((slide, i) => {
    const s = pptx.addSlide();
    s.background = { color: BG };
    if (i === 0) {
      // Title slide: the show title large, its first bullets as the subtitle.
      s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.18, h: 7.5, fill: { color: GOLD }, line: { color: GOLD } });
      s.addText(slide.title, {
        x: 0.9,
        y: 1.9,
        w: 11.5,
        h: 1.6,
        fontSize: 50,
        color: TEXT,
        fontFace: SERIF,
        valign: "bottom",
      });
      if (slide.bullets.length) {
        s.addText(
          slide.bullets.map((b) => ({ text: b, options: { breakLine: true } })),
          { x: 0.9, y: 3.75, w: 11.0, h: 2.6, fontSize: 20, color: MUTED, fontFace: SANS, valign: "top", paraSpaceAfter: 10 },
        );
      }
    } else {
      s.addText(slide.title, { x: 0.6, y: 0.45, w: 12.1, h: 0.9, fontSize: 32, color: GOLD, fontFace: SERIF });
      s.addShape(pptx.ShapeType.rect, {
        x: 0.6,
        y: 1.5,
        w: 12.13,
        h: 5.1,
        fill: { color: PANEL },
        line: { color: PANEL },
        rectRadius: 0.08,
      });
      if (slide.bullets.length) {
        s.addText(
          slide.bullets.map((b) => ({ text: b, options: { bullet: { indent: 20 }, breakLine: true } })),
          {
            x: 0.95,
            y: 1.75,
            w: 11.5,
            h: 4.7,
            fontSize: slide.bullets.length > 5 ? 17 : 19,
            color: TEXT,
            fontFace: SANS,
            valign: "top",
            lineSpacingMultiple: 1.15,
            paraSpaceAfter: 10,
          },
        );
      }
      footer(s, i + 1);
    }
    if (slide.notes) s.addNotes(slide.notes);
  });

  const out = await pptx.write({ outputType: "nodebuffer" });
  return out as Buffer;
}
