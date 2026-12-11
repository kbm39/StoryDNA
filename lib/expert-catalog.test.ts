import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import {
  LITERARY_AGENT_EXPERT_VERSION,
  literaryAgentRuntimeDefinition,
} from "@/experts/literary-agent/runtime-definition.ts";
import { LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH } from "@/lib/expert-review-engine/literary-agent-constitution-hash.ts";
import { hashExpertRuntimeDefinition } from "@/lib/expert-review-engine/types.ts";
import { hashExpertDefinition } from "@/lib/expert-registry/definition-hash.ts";
import { literaryAgentRegistryDefinitionV1 } from "@/lib/expert-registry/seed/literary-agent-registry.v1.ts";
import {
  EXPERT_CATALOG_ENTRIES,
  EXPERT_CATALOG_KEY_ORDER,
  getExpertCatalogEntry,
  getLiteraryAgentCatalogEntry,
  listExpertCatalogEntries,
  type ExpertCatalogKey,
} from "./expert-catalog.ts";
import {
  canToggleExpertSelection,
  createDefaultExpertSelection,
  hasLaunchableSelection,
  hasNonLiteraryAgentLaunchableSelection,
  isDevelopmentalEditorSelected,
  isLibrarianSelected,
  isLineEditorSelected,
  isLiteraryAgentSelected,
  isMilitaryExpertSelected,
  listComingSoonExpertKeys,
  listSelectableExpertKeys,
  shouldStartLiteraryAgentWorkflow,
  toggleExpertSelection,
} from "./expert-team-selection.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RUNTIME_HASH =
  "bb022e5dce030d053c13b7720c92f253fbc70d3e09eb9c474d3616e33eab813b";
const CONSTITUTION_HASH =
  "3c6f5df3f7dbef286f2f36aab82c807b66615005acd3153227287f33b4ee6ac2";
const REGISTRY_SEED_HASH =
  "beb0c2966feb87fd003dbf174b3ace22eb9a586ac92c8e1eddbcd19ffecaa64e";

function read(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

describe("expert catalog", () => {
  it("1. contains exactly seven entries", () => {
    assert.equal(listExpertCatalogEntries().length, 7);
    assert.equal(EXPERT_CATALOG_ENTRIES.length, 7);
  });

  it("2. Literary Agent appears first", () => {
    assert.equal(EXPERT_CATALOG_KEY_ORDER[0], "literary_agent");
    assert.equal(EXPERT_CATALOG_ENTRIES[0]!.sortOrder, 1);
  });

  it("3. Literary Agent status is available", () => {
    const entry = getLiteraryAgentCatalogEntry();
    assert.equal(entry.availability, "available");
    assert.equal(entry.statusLabel, "Available");
  });

  it("4. Literary Agent certification is certified", () => {
    const entry = getLiteraryAgentCatalogEntry();
    assert.equal(entry.certificationStatus, "certified");
    assert.equal(entry.certificationLabel, "Certified");
  });

  it("5. Literary Agent selection is enabled", () => {
    assert.equal(getLiteraryAgentCatalogEntry().selectionEnabled, true);
    assert.ok(canToggleExpertSelection(getLiteraryAgentCatalogEntry()));
  });

  it("6. Archivist appears available, certified, and selectable", () => {
    const entry = EXPERT_CATALOG_ENTRIES.find((e) => e.key === "archivist");
    assert.ok(entry);
    assert.equal(entry.availability, "available");
    assert.equal(entry.certificationStatus, "certified");
    assert.equal(entry.selectionEnabled, true);
    assert.equal(entry.sortOrder, 2);
  });

  it("7. Developmental Editor appears", () => {
    assert.ok(EXPERT_CATALOG_ENTRIES.some((e) => e.key === "developmental_editor"));
  });

  it("8. Line Editor appears", () => {
    assert.ok(EXPERT_CATALOG_ENTRIES.some((e) => e.key === "line_editor"));
  });

  it("9. Psychologist appears", () => {
    assert.ok(EXPERT_CATALOG_ENTRIES.some((e) => e.key === "psychologist"));
  });

  it("10. Librarian appears", () => {
    assert.ok(EXPERT_CATALOG_ENTRIES.some((e) => e.displayName === "Librarian"));
  });

  it("11. Military Expert appears", () => {
    assert.ok(EXPERT_CATALOG_ENTRIES.some((e) => e.key === "military_expert"));
  });

  it("12. remaining uncertified experts show Coming Soon", () => {
    const comingSoon = listComingSoonExpertKeys();
    assert.equal(comingSoon.length, 1);
    assert.deepEqual(comingSoon, ["psychologist"]);
    for (const key of comingSoon) {
      const entry = EXPERT_CATALOG_ENTRIES.find((e) => e.key === key)!;
      assert.equal(entry.statusLabel, "Coming Soon");
    }
  });

  it("13. Coming Soon selection controls remain disabled", () => {
    for (const key of listComingSoonExpertKeys()) {
      const entry = EXPERT_CATALOG_ENTRIES.find((e) => e.key === key)!;
      assert.equal(entry.selectionEnabled, false);
      assert.equal(canToggleExpertSelection(entry), false);
    }
  });

  it("14. disabled experts cannot update selected state", () => {
    let selected = createDefaultExpertSelection();
    for (const key of listComingSoonExpertKeys()) {
      const before = new Set(selected);
      selected = toggleExpertSelection(selected, key);
      assert.deepEqual([...selected].sort(), [...before].sort());
    }
  });

  it("15. Coming Soon experts cannot invoke launch alone", () => {
    const selected = new Set<ExpertCatalogKey>(listComingSoonExpertKeys());
    assert.equal(shouldStartLiteraryAgentWorkflow(selected), false);
    assert.equal(hasLaunchableSelection(selected), false);
  });

  it("16. Literary Agent can be selected", () => {
    let selected = new Set<ExpertCatalogKey>();
    selected = toggleExpertSelection(selected, "literary_agent");
    assert.ok(isLiteraryAgentSelected(selected));
  });

  it("17. Literary Agent can be deselected", () => {
    let selected = createDefaultExpertSelection();
    selected = toggleExpertSelection(selected, "literary_agent");
    assert.equal(isLiteraryAgentSelected(selected), false);
  });

  it("18. primary action disables when no available expert is selected", () => {
    const selected = new Set<ExpertCatalogKey>();
    assert.equal(hasLaunchableSelection(selected), false);
  });

  it("19. primary action enables when a certified expert is selected", () => {
    assert.equal(hasLaunchableSelection(createDefaultExpertSelection()), true);
    assert.equal(hasLaunchableSelection(new Set(["archivist"])), true);
    assert.equal(hasLaunchableSelection(new Set(["developmental_editor"])), true);
    assert.equal(hasLaunchableSelection(new Set(["line_editor"])), true);
    assert.equal(hasLaunchableSelection(new Set(["military_expert"])), true);
    assert.equal(hasLaunchableSelection(new Set(["librarian"])), true);
  });

  it("19b. non-LA selection is detected without implying UI launch", () => {
    assert.equal(hasNonLiteraryAgentLaunchableSelection(createDefaultExpertSelection()), false);
    assert.equal(
      hasNonLiteraryAgentLaunchableSelection(new Set(["literary_agent", "developmental_editor"])),
      true,
    );
    assert.equal(hasNonLiteraryAgentLaunchableSelection(new Set(["developmental_editor"])), true);
    assert.equal(shouldStartLiteraryAgentWorkflow(new Set(["developmental_editor"])), false);
  });

  it("19b. Developmental Editor selection is detected for Execute Expert UI", () => {
    assert.equal(isDevelopmentalEditorSelected(createDefaultExpertSelection()), false);
    assert.equal(isDevelopmentalEditorSelected(new Set(["developmental_editor"])), true);
    assert.equal(
      isDevelopmentalEditorSelected(new Set(["literary_agent", "developmental_editor"])),
      true,
    );
  });

  it("19c. Line Editor selection is detected for Execute Expert UI", () => {
    assert.equal(isLineEditorSelected(createDefaultExpertSelection()), false);
    assert.equal(isLineEditorSelected(new Set(["line_editor"])), true);
    assert.equal(isLineEditorSelected(new Set(["literary_agent", "line_editor"])), true);
  });

  it("19d. Military Expert selection is detected for Execute Expert UI", () => {
    assert.equal(isMilitaryExpertSelected(createDefaultExpertSelection()), false);
    assert.equal(isMilitaryExpertSelected(new Set(["military_expert"])), true);
    assert.equal(
      isMilitaryExpertSelected(new Set(["literary_agent", "military_expert"])),
      true,
    );
  });

  it("19e. Librarian selection is detected for Execute Expert UI", () => {
    assert.equal(isLibrarianSelected(createDefaultExpertSelection()), false);
    assert.equal(isLibrarianSelected(new Set(["librarian"])), true);
    assert.equal(isLibrarianSelected(new Set(["literary_agent", "librarian"])), true);
  });

  it("20. existing Literary Agent production action remains the launch path", () => {
    const source = read("app/manuscripts/[id]/RunAgentReviewButton.tsx");
    assert.match(source, /await startLiteraryAgentPublishingWorkflow\(manuscriptId\)/);
    assert.match(source, /Run Literary Agent/);
    assert.match(source, /otherExpertsSelected/);
    assert.match(source, /developmentalEditorSelected/);
    assert.match(source, /lineEditorSelected/);
    assert.match(source, /militaryExpertSelected/);
    assert.match(source, /librarianSelected/);
    assert.match(source, /Execute Line Editor/);
    assert.match(source, /Execute Developmental Editor/);
    assert.doesNotMatch(source, /runFreshEditorialGeneration/);
    assert.doesNotMatch(source, /runExpertReview/);
    assert.doesNotMatch(source, /executeExpert/);
    assert.equal(
      (source.match(/await startLiteraryAgentPublishingWorkflow\(manuscriptId\)/g) ?? []).length,
      1,
    );
  });

  it("21. no new engine execution method is called from UI launch button", () => {
    const source = read("app/manuscripts/[id]/RunAgentReviewButton.tsx");
    assert.doesNotMatch(source, /runLiteraryAgentReplay/);
    assert.doesNotMatch(source, /runLiteraryAgentDeterministicParity/);
    assert.doesNotMatch(source, /executeExpertPlugin/);
  });

  it("22. runExpertReview is not imported by the UI", () => {
    const files = [
      "app/components/reviews/ExpertTeamSelector.tsx",
      "app/manuscripts/[id]/LiteraryAgentPublishingSection.tsx",
      "app/manuscripts/[id]/RunAgentReviewButton.tsx",
    ];
    for (const file of files) {
      const source = read(file);
      assert.doesNotMatch(source, /runExpertReview/);
      assert.doesNotMatch(source, /run-expert-review/);
    }
  });

  it("23. parity harness is not imported by the UI", () => {
    const files = [
      "app/components/reviews/ExpertTeamSelector.tsx",
      "app/manuscripts/[id]/LiteraryAgentPublishingSection.tsx",
      "app/manuscripts/[id]/RunAgentReviewButton.tsx",
    ];
    for (const file of files) {
      const source = read(file);
      assert.doesNotMatch(source, /literary-agent-parity/);
      assert.doesNotMatch(source, /runLiteraryAgentDeterministicParity/);
    }
  });

  it("24. replay harness is not imported by the UI", () => {
    const files = [
      "app/components/reviews/ExpertTeamSelector.tsx",
      "app/manuscripts/[id]/LiteraryAgentPublishingSection.tsx",
      "app/manuscripts/[id]/RunAgentReviewButton.tsx",
    ];
    for (const file of files) {
      const source = read(file);
      assert.doesNotMatch(source, /literary-agent-replay/);
      assert.doesNotMatch(source, /runLiteraryAgentReplay/);
    }
  });

  it("25. Coming Soon experts remain in catalog entries", () => {
    for (const key of listComingSoonExpertKeys()) {
      assert.ok(EXPERT_CATALOG_ENTRIES.some((entry) => entry.key === key));
    }
  });

  it("26. certification and status labels are explicit text fields", () => {
    for (const entry of EXPERT_CATALOG_ENTRIES) {
      assert.ok(entry.statusLabel.length > 0);
      assert.ok(entry.certificationLabel.length > 0);
      assert.notEqual(entry.statusLabel, entry.certificationLabel);
    }
    assert.equal(getLiteraryAgentCatalogEntry().statusLabel, "Available");
    assert.equal(getLiteraryAgentCatalogEntry().certificationLabel, "Certified");
  });

  it("27. selector layout uses responsive grid without horizontal overflow classes", () => {
    const source = read("app/components/reviews/ExpertTeamSelector.tsx");
    assert.match(source, /grid gap-4 md:grid-cols-2 xl:grid-cols-3/);
    assert.doesNotMatch(source, /overflow-x-auto/);
    assert.doesNotMatch(source, /min-w-\[/);
  });

  it("28. Literary Agent launch gating preserves workflow-only path", () => {
    const section = read("app/manuscripts/[id]/LiteraryAgentPublishingSection.tsx");
    assert.match(section, /hasLaunchableSelection/);
    assert.match(section, /hasNonLiteraryAgentLaunchableSelection/);
    assert.match(section, /shouldStartLiteraryAgentWorkflow/);
    assert.match(section, /literaryAgentSelected/);
    assert.match(section, /otherExpertsSelected/);
    assert.match(section, /isDevelopmentalEditorSelected/);
    assert.match(section, /ExecuteDevelopmentalEditorPanel/);
    assert.match(section, /isLineEditorSelected/);
    assert.match(section, /ExecuteLineEditorPanel/);
    assert.match(section, /isMilitaryExpertSelected/);
    assert.match(section, /ExecuteMilitaryExpertPanel/);
    assert.match(section, /isLibrarianSelected/);
    assert.match(section, /ExecuteLibrarianPanel/);
    assert.doesNotMatch(section, /runFreshEditorialGeneration/);
    assert.doesNotMatch(section, /executeExpert/);
  });

  it("28a. Developmental Editor Execute Expert UI is wired separately from Run", () => {
    const panel = read("app/manuscripts/[id]/ExecuteDevelopmentalEditorPanel.tsx");
    const action = read("app/actions/developmental-editor-execute.ts");
    const runner = read("lib/developmental-editor-execute/run.ts");
    const handoff = read("app/manuscripts/[id]/LiteraryAgentHandoffPreview.tsx");
    assert.match(panel, /executeDevelopmentalEditorAction/);
    assert.match(panel, /DEVELOPMENTAL_EDITOR_EXECUTE_ACK/);
    assert.match(action, /runDevelopmentalEditorExecuteForManuscript/);
    assert.match(runner, /executeExpert/);
    assert.match(runner, /mode: "live"/);
    assert.match(handoff, /Available · structure/);
    assert.match(handoff, /Available · prose/);
    assert.doesNotMatch(handoff, /Coming Soon/);
  });

  it("28b. Line Editor Execute Expert UI is wired separately from Run", () => {
    const panel = read("app/manuscripts/[id]/ExecuteLineEditorPanel.tsx");
    const action = read("app/actions/line-editor-execute.ts");
    const runner = read("lib/line-editor-execute/run.ts");
    assert.match(panel, /executeLineEditorAction/);
    assert.match(panel, /listLineEditorChaptersAction/);
    assert.match(panel, /ReviewScope/);
    assert.match(panel, /selectedChapterIndices/);
    assert.match(panel, /LINE_EDITOR_EXECUTE_ACK/);
    assert.match(action, /runLineEditorExecuteForManuscript/);
    assert.match(action, /listLineEditorChaptersAction/);
    assert.match(runner, /executeExpert/);
    assert.match(runner, /review_scope/);
    assert.match(runner, /chapter_indices/);
    assert.match(runner, /mode: "live"/);
  });

  it("28c. Military Expert Execute Expert UI is wired separately from Run", () => {
    const panel = read("app/manuscripts/[id]/ExecuteMilitaryExpertPanel.tsx");
    const action = read("app/actions/military-expert-execute.ts");
    const runner = read("lib/military-expert-execute/run.ts");
    assert.match(panel, /executeMilitaryExpertAction/);
    assert.match(panel, /listMilitaryExpertChaptersAction/);
    assert.match(panel, /ReviewScope/);
    assert.match(panel, /selectedChapterIndices/);
    assert.match(panel, /MILITARY_EXPERT_EXECUTE_ACK/);
    assert.match(panel, /realism_status/);
    assert.match(panel, /operational_impact/);
    assert.match(action, /runMilitaryExpertExecuteForManuscript/);
    assert.match(action, /listMilitaryExpertChaptersAction/);
    assert.match(runner, /executeExpert/);
    assert.match(runner, /review_scope/);
    assert.match(runner, /chapter_indices/);
    assert.match(runner, /mode: "live"/);
  });

  it("28d. Librarian Execute Expert UI is wired separately from Run", () => {
    const panel = read("app/manuscripts/[id]/ExecuteLibrarianPanel.tsx");
    const action = read("app/actions/librarian-execute.ts");
    const runner = read("lib/librarian-execute/run.ts");
    assert.match(panel, /executeLibrarianAction/);
    assert.match(panel, /listLibrarianChaptersAction/);
    assert.match(panel, /ReviewScope/);
    assert.match(panel, /selectedChapterIndices/);
    assert.match(panel, /LIBRARIAN_EXECUTE_ACK/);
    assert.match(panel, /accuracy_status|realism_status/);
    assert.match(panel, /research_impact|operational_impact/);
    assert.match(action, /runLibrarianExecuteForManuscript/);
    assert.match(action, /listLibrarianChaptersAction/);
    assert.match(runner, /executeExpert/);
    assert.match(runner, /review_scope/);
    assert.match(runner, /chapter_indices/);
    assert.match(runner, /mode: "live"/);
  });

  it("29. executionAllowed remains false repository-wide", () => {
    const source = read("lib/expert-review-engine/run-expert-review.ts");
    assert.match(source, /executionAllowed:\s*false/);
    assert.doesNotMatch(source, /executionAllowed:\s*true/);
  });

  it("30. canonical hashes remain unchanged", () => {
    assert.equal(hashExpertRuntimeDefinition(literaryAgentRuntimeDefinition()), RUNTIME_HASH);
    assert.equal(LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH, CONSTITUTION_HASH);
    assert.equal(hashExpertDefinition(literaryAgentRegistryDefinitionV1()), REGISTRY_SEED_HASH);
    assert.equal(LITERARY_AGENT_EXPERT_VERSION, literaryAgentRuntimeDefinition().expert_version);
  });

  it("31. no migration or replay feature flag added by catalog files", () => {
    const catalog = read("lib/expert-catalog.ts");
    const selection = read("lib/expert-team-selection.ts");
    assert.doesNotMatch(catalog, /0024/);
    assert.doesNotMatch(selection, /EXPERT_LITERARY_AGENT_REPLAY_ENABLED/);
    assert.doesNotMatch(catalog, /runExpertReview/);
    assert.equal(listSelectableExpertKeys().length, 6);
    assert.deepEqual(listSelectableExpertKeys(), [
      "literary_agent",
      "archivist",
      "developmental_editor",
      "line_editor",
      "librarian",
      "military_expert",
    ]);
  });
});

describe("expert catalog truthfulness", () => {
  it("marks Execute-wired certified experts Available (not Coming Soon)", () => {
    for (const key of [
      "developmental_editor",
      "line_editor",
      "librarian",
      "military_expert",
    ] as const) {
      const entry = getExpertCatalogEntry(key);
      assert.ok(entry);
      assert.equal(entry.availability, "available");
      assert.equal(entry.certificationStatus, "certified");
      assert.equal(entry.selectionEnabled, true);
      assert.equal(entry.statusLabel, "Available");
      assert.doesNotMatch(entry.statusLabel, /Coming Soon/i);
    }
  });

  it("keeps uncertified experts Coming Soon / Planned", () => {
    for (const entry of EXPERT_CATALOG_ENTRIES) {
      if (
        entry.key === "literary_agent" ||
        entry.key === "archivist" ||
        entry.key === "developmental_editor" ||
        entry.key === "line_editor" ||
        entry.key === "librarian" ||
        entry.key === "military_expert"
      ) {
        continue;
      }
      assert.notEqual(entry.availability, "available");
      assert.notEqual(entry.certificationStatus, "certified");
      assert.match(entry.statusLabel, /Coming Soon/i);
      assert.match(entry.certificationLabel, /Planned/i);
    }
  });

  it("does not expose operational language for coming soon experts", () => {
    for (const entry of EXPERT_CATALOG_ENTRIES) {
      if (entry.availability !== "coming_soon") continue;
      assert.doesNotMatch(entry.statusLabel, /^(Ready|Active|Built)$/i);
      assert.doesNotMatch(entry.shortDescription, /\bexecute\b/i);
    }
  });
});
