export interface DeckSlide {
  title: string;
  bullets: string[];
  /** What the author says aloud on this slide, from a `Notes:` line. */
  notes: string;
}

function stripMd(s: string): string {
  return s
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`(.*?)`/g, "$1")
    .replace(/^#+\s*/, "")
    .trim();
}

/** Parse deck markdown (one slide per `##` heading, optional `Notes:` line) into slides. */
export function parseSlides(markdown: string): DeckSlide[] {
  const slides: DeckSlide[] = [];
  let cur: DeckSlide | null = null;
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    const heading = line.match(/^##\s+(.*)$/);
    if (heading) {
      cur = { title: stripMd(heading[1]), bullets: [], notes: "" };
      slides.push(cur);
      continue;
    }
    if (!cur || !line) continue;
    const notes = line.match(/^(?:[-*]\s+)?(?:\*\*)?(?:speaker\s+)?notes?:(?:\*\*)?\s*(.*)$/i);
    if (notes) {
      cur.notes = [cur.notes, stripMd(notes[1])].filter(Boolean).join(" ");
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (bullet) cur.bullets.push(stripMd(bullet[1]));
    else if (!line.startsWith("#")) cur.bullets.push(stripMd(line));
  }
  return slides.filter((s) => s.title || s.bullets.length);
}
