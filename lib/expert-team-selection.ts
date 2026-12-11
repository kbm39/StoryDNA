import {
  EXPERT_CATALOG_ENTRIES,
  type ExpertCatalogEntry,
  type ExpertCatalogKey,
} from "./expert-catalog.ts";

export type SelectedExpertKeys = ReadonlySet<ExpertCatalogKey>;

const catalogByKey = new Map(EXPERT_CATALOG_ENTRIES.map((entry) => [entry.key, entry]));

export function createDefaultExpertSelection(): SelectedExpertKeys {
  return new Set<ExpertCatalogKey>(["literary_agent"]);
}

export function getCatalogEntry(key: ExpertCatalogKey): ExpertCatalogEntry {
  const entry = catalogByKey.get(key);
  if (!entry) throw new Error(`Unknown expert catalog key: ${key}`);
  return entry;
}

export function canToggleExpertSelection(entry: ExpertCatalogEntry): boolean {
  return entry.selectionEnabled && entry.availability === "available";
}

export function toggleExpertSelection(
  selected: SelectedExpertKeys,
  key: ExpertCatalogKey,
): SelectedExpertKeys {
  const entry = getCatalogEntry(key);
  if (!canToggleExpertSelection(entry)) {
    return selected;
  }

  const next = new Set(selected);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  return next;
}

export function isExpertSelected(selected: SelectedExpertKeys, key: ExpertCatalogKey): boolean {
  return selected.has(key);
}

export function isLiteraryAgentSelected(selected: SelectedExpertKeys): boolean {
  return selected.has("literary_agent");
}

export function isDevelopmentalEditorSelected(selected: SelectedExpertKeys): boolean {
  return (
    selected.has("developmental_editor") &&
    canToggleExpertSelection(getCatalogEntry("developmental_editor"))
  );
}

export function isLineEditorSelected(selected: SelectedExpertKeys): boolean {
  return selected.has("line_editor") && canToggleExpertSelection(getCatalogEntry("line_editor"));
}

export function isMilitaryExpertSelected(selected: SelectedExpertKeys): boolean {
  return (
    selected.has("military_expert") &&
    canToggleExpertSelection(getCatalogEntry("military_expert"))
  );
}

export function isLibrarianSelected(selected: SelectedExpertKeys): boolean {
  return selected.has("librarian") && canToggleExpertSelection(getCatalogEntry("librarian"));
}

const LAUNCHABLE_EXPERT_KEYS = [
  "literary_agent",
  "archivist",
  "developmental_editor",
  "line_editor",
  "military_expert",
  "librarian",
] as const satisfies readonly ExpertCatalogKey[];

export function hasLaunchableSelection(selected: SelectedExpertKeys): boolean {
  for (const key of LAUNCHABLE_EXPERT_KEYS) {
    if (!selected.has(key)) continue;
    const entry = getCatalogEntry(key);
    if (canToggleExpertSelection(entry)) return true;
  }
  return false;
}

/** Literary Agent Publishing Workflow launches only when Literary Agent is selected. */
export function shouldStartLiteraryAgentWorkflow(selected: SelectedExpertKeys): boolean {
  return isLiteraryAgentSelected(selected);
}

/**
 * True when Archivist / DE / LE / Military / Librarian are selected.
 * Expert Team Run still launches Literary Agent Publishing Workflow only —
 * those experts use separate Execute Expert panels when selected.
 */
export function hasNonLiteraryAgentLaunchableSelection(
  selected: SelectedExpertKeys,
): boolean {
  return listSelectedLaunchableExpertKeys(selected).some((key) => key !== "literary_agent");
}

export function listSelectedLaunchableExpertKeys(
  selected: SelectedExpertKeys,
): ExpertCatalogKey[] {
  return LAUNCHABLE_EXPERT_KEYS.filter((key) => {
    if (!selected.has(key)) return false;
    return canToggleExpertSelection(getCatalogEntry(key));
  });
}

export function listComingSoonExpertKeys(): ExpertCatalogKey[] {
  return EXPERT_CATALOG_ENTRIES.filter((entry) => entry.availability === "coming_soon").map(
    (entry) => entry.key,
  );
}

export function listSelectableExpertKeys(): ExpertCatalogKey[] {
  return EXPERT_CATALOG_ENTRIES.filter((entry) => canToggleExpertSelection(entry)).map(
    (entry) => entry.key,
  );
}
