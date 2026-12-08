/**
 * Split a Literary Agent markdown memo into heading → body excerpts.
 * Used as fallback when structured issues are absent.
 */

export interface MemoSectionExcerpt {
  heading: string;
  body: string;
  items: string[];
}

const DEV_MEMO_HEADINGS = [
  /^##\s*story\s+assessment\b/i,
  /^##\s*opening\/middle\/ending\s+assessment\b/i,
  /^##\s*character\s+assessment\b/i,
  /^##\s*top\s*5\s+revision\s+priorities\b/i,
  /^##\s*weaknesses?\b/i,
  /^##\s*areas?\s+for\s+improvement\b/i,
  /^##\s*revision\s+priorities\b/i,
];

const LINE_MEMO_HEADINGS = [
  /^##\s*dialogue\s*&\s*voice\s+assessment\b/i,
  /^##\s*suggested\s+cuts\b/i,
];

const RETAINED_MEMO_HEADINGS = [
  /^##\s*commercial\s+assessment\b/i,
  /^##\s*market\s+positioning\b/i,
  /^##\s*decision\b/i,
  /^##\s*executive\s+recommendation\b/i,
  /^##\s*final\s+recommendation\b/i,
];

export function splitMemoSections(memo: string): MemoSectionExcerpt[] {
  const lines = memo.replace(/\r\n/g, "\n").split("\n");
  const sections: MemoSectionExcerpt[] = [];
  let heading = "";
  let bodyLines: string[] = [];

  const flush = () => {
    if (!heading && bodyLines.every((l) => !l.trim())) return;
    const body = bodyLines.join("\n").trim();
    sections.push({
      heading: heading || "(preamble)",
      body,
      items: parseListItems(body),
    });
  };

  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      flush();
      heading = line.replace(/^##\s+/, "").trim();
      bodyLines = [];
      continue;
    }
    bodyLines.push(line);
  }
  flush();
  return sections;
}

export function parseListItems(section: string): string[] {
  const lines = section.split("\n").map((l) => l.trim()).filter(Boolean);
  const items: string[] = [];
  let current = "";

  for (const line of lines) {
    const numbered = line.match(/^\d+[\.)]\s+(.+)/);
    const bulleted = line.match(/^[-*]\s+(.+)/);
    if (numbered || bulleted) {
      if (current) items.push(current.trim());
      current = (numbered?.[1] ?? bulleted?.[1] ?? line).trim();
    } else if (current) {
      current += ` ${line}`;
    }
  }
  if (current) items.push(current.trim());
  return items.filter((i) => i.length > 20);
}

export function classifyMemoHeading(
  heading: string,
): "developmental_editor" | "line_editor" | "literary_agent" | null {
  const normalized = heading.startsWith("##") ? heading : `## ${heading}`;
  if (DEV_MEMO_HEADINGS.some((re) => re.test(normalized))) return "developmental_editor";
  if (LINE_MEMO_HEADINGS.some((re) => re.test(normalized))) return "line_editor";
  if (RETAINED_MEMO_HEADINGS.some((re) => re.test(normalized))) return "literary_agent";
  return null;
}

export function excerptMemoSectionsForTarget(
  memo: string,
  target: "developmental_editor" | "line_editor" | "literary_agent",
  maxExcerpts = 6,
): string[] {
  const out: string[] = [];
  for (const section of splitMemoSections(memo)) {
    if (classifyMemoHeading(section.heading) !== target) continue;
    const snippet = section.items.length > 0
      ? `${section.heading}: ${section.items.slice(0, 3).join(" | ")}`
      : `${section.heading}: ${section.body.slice(0, 280)}`;
    const trimmed = snippet.trim();
    if (trimmed.length > 0) out.push(trimmed);
    if (out.length >= maxExcerpts) break;
  }
  return out;
}
