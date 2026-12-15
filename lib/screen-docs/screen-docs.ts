/**
 * Shared helpers for the screen documents (treatment and pitch deck):
 * the house style clean-up, and the Galleywright context block that grounds
 * them in the author's confirmed canon, their season map and who they are.
 * Pure; the server actions gather the data.
 */

/**
 * House rule: no em dashes, en dashes, double hyphens or middle dots in text
 * the author sees. A number range becomes "6 to 8"; a dash after a short
 * label at the start of a heading or bold run ("Episode 1 — Title") becomes a
 * colon; any other becomes a comma.
 */
export function cleanScreenDoc(md: string): string {
  return md
    .split("\n")
    .map((line) => {
      let s = line.replace(/(\d)\s*[–—]\s*(\d)/g, "$1 to $2");
      s = s.replace(/^(\s*(?:#{1,6}\s+(?:\*\*)?|[-*]\s+(?:\*\*)?|\*\*))([^—–\n]{1,60}?)\s+[—–]\s+/, "$1$2: ");
      s = s.replace(/\s*[—–]\s*/g, ", ").replace(/\s--\s/g, ", ");
      s = s.replace(/\s+·\s+/g, ", ").replace(/·/g, ",");
      return s.replace(/,\s*,/g, ",").replace(/,\s*([.;:!?])/g, "$1");
    })
    .join("\n");
}

export interface ScreenContextInput {
  authorName?: string | null;
  authorEmail?: string | null;
  bible: Array<{ kind: string; name: string; summary: string }>;
  map?: {
    logline: string;
    pitch: string;
    episodes: Array<{ number: number; title: string; summary: string }>;
  } | null;
}

const MAX_BIBLE_CHARS = 9000;

/** The block appended to the treatment or deck prompt. Empty when there is nothing to add. */
export function screenContextBlock(input: ScreenContextInput): string {
  const parts: string[] = [];
  if (input.bible.length) {
    let used = 0;
    const lines: string[] = [];
    for (const e of input.bible) {
      const line = `- [${e.kind}] ${e.name}: ${e.summary.replace(/\s+/g, " ").trim()}`;
      if (used + line.length > MAX_BIBLE_CHARS) break;
      lines.push(line);
      used += line.length;
    }
    parts.push(
      `CONFIRMED STORY BIBLE (the author has confirmed these facts as canon; names, ages, ranks, relationships and rules here win over any guess):\n${lines.join("\n")}`,
    );
  }
  if (input.map) {
    const eps = input.map.episodes
      .map((e) => `- Episode ${e.number}: ${e.title}. ${e.summary}`)
      .join("\n");
    parts.push(
      `THE AUTHOR'S SEASON MAP (from Galleywright's Screen Adaptation; keep the logline, the episode count and the episode order consistent with it unless the requested format needs a different count, and say so if it does):\nLogline: ${input.map.logline}\nPitch: ${input.map.pitch}\n${eps}`,
    );
  }
  if (input.authorName || input.authorEmail) {
    parts.push(
      `THE AUTHOR (for the closing ask and any "from the author" line; if the manuscript carries a pen name on its title page, use the pen name as the byline): ${[input.authorName, input.authorEmail].filter(Boolean).join(", ")}`,
    );
  }
  if (!parts.length) return "";
  return `\n\n---\nGALLEYWRIGHT CONTEXT\n${parts.join("\n\n")}\n---`;
}

/** House rules every screen document follows, appended to its instructions. */
export const SCREEN_DOC_HOUSE_RULES = `
HOUSE RULES (these override the format above where they conflict):
- Never use em dashes, en dashes, double hyphens or middle dots. Use commas, colons, periods, or recast the sentence. Write ranges as "6 to 8".
- The logline names the protagonist and states the specific stakes of THIS story; no generic "a dedicated operative" phrasing.
- Comparable titles must be real, released shows or films. Label them as suggested comparables; they are positioning, not facts about the book.
- Everything here is a draft proposal for the author to edit; do not present market claims as certain.`;
