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
