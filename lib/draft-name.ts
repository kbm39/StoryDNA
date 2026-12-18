const TAG = /\s*\((?:Galleywright|StoryDNA|Marginalia House) v\d+\)/gi;

/** The book's file name without the version tags that saved drafts add. */
export function baseDraftName(filename: string): string {
  return filename.replace(/\.docx$/i, "").replace(TAG, "").trim();
}

/** A saved draft's file name: the book's name plus one version tag. */
export function draftFileName(filename: string, versionNumber?: number | null): string {
  const tags = filename.match(TAG) ?? [];
  const last = versionNumber ? ` (Galleywright v${versionNumber})` : (tags[tags.length - 1] ?? "");
  return `${baseDraftName(filename)}${last.startsWith(" ") ? last : last ? ` ${last.trim()}` : ""}.docx`;
}

/**
 * The book's title for its next uploaded draft: the revision number at the
 * end goes up by one ("Price_of_Redemption_REVISED-27" becomes REVISED-28).
 * A title with no revision number gets one, numbered after the draft it
 * becomes. Dates and other numbers are left alone.
 */
export function nextVersionTitle(title: string, versionNumber: number): string {
  const t = title.trim();
  const m = t.match(/^(.*?(?:REVISED|Revised|revised|REVISION|Revision|revision|REV|Rev|Draft|DRAFT|draft|Version|VERSION|version|v|V)[\s_-]*)(\d+)\s*$/);
  if (m) {
    const n = m[2]!;
    const next = String(Number(n) + 1).padStart(n.length, "0");
    return `${m[1]}${next}`;
  }
  const sep = t.includes(" ") ? " " : "_";
  return `${t}${sep}REVISED-${versionNumber}`;
}
