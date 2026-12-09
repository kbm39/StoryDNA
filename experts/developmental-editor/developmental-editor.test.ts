import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { developmentalEditorDefinitionV1 } from "@/lib/expert-registry/seed/developmental-editor.v1.ts";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/registry/in-code.ts";
import { loadDevelopmentalEditorDraftRuntimeDefinition } from "@/lib/expert-review-engine/registry/draft-experts.ts";
import {
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_VERSION,
} from "./contracts.ts";
import { DEVELOPMENTAL_EDITOR } from "./definition.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";

describe("Developmental Editor scaffold", () => {
  it("pins draft identity and remains disabled", () => {
    const runtime = developmentalEditorRuntimeDefinition();
    assert.equal(DEVELOPMENTAL_EDITOR.id, DEVELOPMENTAL_EDITOR_KEY);
    assert.equal(runtime.expert_key, DEVELOPMENTAL_EDITOR_KEY);
    assert.equal(runtime.expert_version, DEVELOPMENTAL_EDITOR_VERSION);
    assert.equal(runtime.enabled, false);
    assert.equal(runtime.publishing_policy.authoritative, false);
    assert.equal(runtime.validation_plugins.length, 1);
    assert.equal(runtime.repair_plugins.length, 1);
    assert.equal(runtime.normalization_plugins.length, 1);
    assert.equal(runtime.next_best_action.includes("not yet available"), true);
  });

  it("keeps registry seed unwired and catalog Coming Soon", () => {
    const seed = developmentalEditorDefinitionV1();
    assert.equal(seed.registry_metadata.execution_wired, false);
    assert.equal(seed.versioning.lifecycle_status, "draft");

    const catalog = getExpertCatalogEntry("developmental_editor");
    assert.ok(catalog);
    assert.equal(catalog.availability, "coming_soon");
    assert.equal(catalog.selectionEnabled, false);
  });

  it("loads as draft only and stays out of production bootstrap", () => {
    const draft = loadDevelopmentalEditorDraftRuntimeDefinition();
    assert.equal(draft.expert_key, DEVELOPMENTAL_EDITOR_KEY);
    assert.equal(draft.enabled, false);

    clearExpertRuntimeRegistryForTests();
    bootstrapExpertRuntimeRegistry();
    assert.equal(getExpertRuntimeDefinition("developmental_editor"), null);
    assert.equal(
      getExpertRuntimeDefinition("developmental_editor", { includeDisabled: true }),
      null,
    );
    assert.ok(getExpertRuntimeDefinition("literary_agent"));
  });
});
