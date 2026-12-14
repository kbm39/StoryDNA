/**
 * One sidebar for everything a manuscript has: the Editorial Desk (one page
 * per expert) and the manuscript tools (one page each, via ?section=).
 */

export type StepMark = "done" | "next" | null;

export interface NavItem {
  key: string;
  label: string;
  href: string;
  mark?: StepMark;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

/** Manuscript tool sections on the manuscript page, in sidebar order. */
export const TOOL_SECTIONS: Array<{ group: string; key: string; label: string }> = [
  { group: "Reviews and revision", key: "reviews", label: "Grade and memo" },
  { group: "Reviews and revision", key: "issues", label: "Issues checklist" },
  { group: "Reviews and revision", key: "revisions", label: "Revisions and score" },
  { group: "Reviews and revision", key: "editorial", label: "Editorial analysis" },
  { group: "Reviews and revision", key: "continuity", label: "Continuity" },
  { group: "Reviews and revision", key: "opening", label: "Opening critique" },
  { group: "Story documents", key: "synopsis", label: "Synopsis" },
  { group: "Story documents", key: "series", label: "Series" },
  { group: "Story documents", key: "treatment", label: "Treatment" },
  { group: "Story documents", key: "screen", label: "Producer’s read" },
  { group: "Story documents", key: "deck", label: "Pitch deck" },
  { group: "Publishing", key: "marketability", label: "Marketability" },
  { group: "Publishing", key: "marketing", label: "Marketing" },
  { group: "Publishing", key: "query", label: "Query letters" },
  { group: "Publishing", key: "submissions", label: "Submissions" },
  { group: "Ideas", key: "brainstorm", label: "Brainstorm" },
];

export const DEFAULT_TOOL_SECTION = "reviews";

/** Retired sections and where their content lives now. */
const SECTION_REDIRECTS: Record<string, string> = { archivist: "continuity", linedit: "reviews" };

export function resolveToolSection(requested: string | undefined | null): string {
  if (requested && SECTION_REDIRECTS[requested]) return SECTION_REDIRECTS[requested]!;
  return TOOL_SECTIONS.some((s) => s.key === requested) ? requested! : DEFAULT_TOOL_SECTION;
}

export function buildManuscriptNav(
  manuscriptId: string,
  marks: { literaryAgent: StepMark; developmentalEditor: StepMark; lineEditor: StepMark },
): NavGroup[] {
  const desk = `/manuscripts/${manuscriptId}/editors`;
  const groups: NavGroup[] = [
    {
      title: "Editorial desk",
      items: [
        { key: "desk:", label: "Overview", href: desk },
        { key: "desk:editor-in-chief", label: "Editor-in-Chief: start here", href: `${desk}/editor-in-chief` },
        { key: "desk:drafts", label: "Your drafts", href: `${desk}/drafts` },
        { key: "desk:literary-agent", label: "1. Literary Agent", href: `${desk}/literary-agent`, mark: marks.literaryAgent },
        {
          key: "desk:developmental-editor",
          label: "2. Developmental Editor",
          href: `${desk}/developmental-editor`,
          mark: marks.developmentalEditor,
        },
        { key: "desk:line-editor", label: "3. Line Editor", href: `${desk}/line-editor`, mark: marks.lineEditor },
        { key: "desk:humanizer", label: "Humanizer", href: `${desk}/humanizer` },
        { key: "desk:military-expert", label: "Military Expert", href: `${desk}/military-expert` },
        { key: "desk:medical-expert", label: "Medical Expert", href: `${desk}/medical-expert` },
        { key: "desk:law-enforcement", label: "US Law Enforcement", href: `${desk}/law-enforcement` },
        { key: "desk:romance", label: "Romance Expert", href: `${desk}/romance` },
        { key: "desk:librarian", label: "Librarian", href: `${desk}/librarian` },
        { key: "desk:screen-adaptation", label: "Screen Adaptation", href: `${desk}/screen-adaptation` },
        { key: "desk:story-bible", label: "Archivist and Story Bible", href: `${desk}/story-bible` },
      ],
    },
  ];
  for (const s of TOOL_SECTIONS) {
    let g = groups.find((x) => x.title === s.group);
    if (!g) {
      g = { title: s.group, items: [] };
      groups.push(g);
    }
    if (s.key === "synopsis") {
      g.items.push({ key: "storydna", label: "Story profile", href: `/storydna/${manuscriptId}` });
    }
    g.items.push({
      key: `tool:${s.key}`,
      label: s.label,
      href: `/manuscripts/${manuscriptId}?section=${s.key}`,
    });
  }
  return groups;
}

/** Sidebar marks from the editorial order (Literary Agent, DE, LE). */
export function stepMarks(status: {
  literaryAgentDone: boolean;
  developmentalEditorRuns: number;
  lineEditorRuns: number;
}): { literaryAgent: StepMark; developmentalEditor: StepMark; lineEditor: StepMark } {
  const laDone = status.literaryAgentDone;
  const deDone = status.developmentalEditorRuns > 0;
  const leDone = status.lineEditorRuns > 0;
  const next = !laDone ? "la" : !deDone ? "de" : !leDone ? "le" : null;
  return {
    literaryAgent: laDone ? "done" : next === "la" ? "next" : null,
    developmentalEditor: deDone ? "done" : next === "de" ? "next" : null,
    lineEditor: leDone ? "done" : next === "le" ? "next" : null,
  };
}
