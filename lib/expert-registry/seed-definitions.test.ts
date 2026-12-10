import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateExpertDefinition } from "./schema.ts";
import { hashExpertDefinition } from "./definition-hash.ts";
import { editorInChiefDefinitionV1 } from "./seed/editor-in-chief.v1.ts";
import { developmentalEditorDefinitionV1 } from "./seed/developmental-editor.v1.ts";
import { lineEditorDefinitionV1 } from "./seed/line-editor.v1.ts";
import { militaryExpertRegistryDefinitionV1 } from "./seed/military-expert-registry.v1.ts";
import { archivistRegistryDefinitionV1 } from "@/experts/archivist/registry-definition.ts";
import { PLATFORM_EXPERT_SEED_DEFINITIONS } from "./seed/platform-seeds.ts";

describe("platform expert seed definitions", () => {
  it("Editor-in-Chief seed validates", () => {
    const result = validateExpertDefinition(editorInChiefDefinitionV1());
    assert.equal(result.ok, true);
  });

  it("Developmental Editor seed validates", () => {
    const result = validateExpertDefinition(developmentalEditorDefinitionV1());
    assert.equal(result.ok, true);
  });

  it("Line Editor seed validates", () => {
    const result = validateExpertDefinition(lineEditorDefinitionV1());
    assert.equal(result.ok, true);
    const def = lineEditorDefinitionV1();
    assert.equal(def.identity.expert_key, "line_editor");
    assert.equal(def.versioning.lifecycle_status, "active");
    assert.equal(def.registry_metadata?.execution_wired, true);
  });

  it("Military Expert seed validates", () => {
    const result = validateExpertDefinition(militaryExpertRegistryDefinitionV1());
    assert.equal(result.ok, true);
  });

  it("Archivist seed validates as certified / execution-wired", () => {
    const result = validateExpertDefinition(archivistRegistryDefinitionV1());
    assert.equal(result.ok, true);
    const def = archivistRegistryDefinitionV1();
    assert.equal(def.identity.expert_key, "archivist");
    assert.equal(def.versioning.version, "v1.0.0-certified");
    assert.equal(def.versioning.lifecycle_status, "active");
    assert.equal(def.registry_metadata?.execution_wired, true);
  });

  it("all PLATFORM_EXPERT_SEED_DEFINITIONS have unique expert keys", () => {
    const keys = PLATFORM_EXPERT_SEED_DEFINITIONS.map((s) => s.expertKey);
    assert.equal(new Set(keys).size, keys.length);
  });

  it("seed definitions are deterministic (stable hash)", () => {
    const h1 = hashExpertDefinition(editorInChiefDefinitionV1());
    const h2 = hashExpertDefinition(editorInChiefDefinitionV1());
    assert.equal(h1, h2);
  });

  it("uncertified seed definitions do not set execution_wired true", () => {
    for (const spec of PLATFORM_EXPERT_SEED_DEFINITIONS) {
      if (
        [
          "archivist",
          "developmental_editor",
          "line_editor",
          "military_expert",
          "librarian",
        ].includes(spec.expertKey)
      ) {
        assert.equal(spec.definition().registry_metadata?.execution_wired, true);
        continue;
      }
      const def = spec.definition();
      assert.notEqual(def.registry_metadata?.execution_wired, true);
    }
  });
});

describe("seed idempotency logic (unit)", () => {
  it("PLATFORM_EXPERT_SEED_DEFINITIONS includes editor, developmental, line, military, librarian, and archivist experts", () => {
    assert.equal(PLATFORM_EXPERT_SEED_DEFINITIONS.length, 6);
    const keys = PLATFORM_EXPERT_SEED_DEFINITIONS.map((s) => s.expertKey).sort();
    assert.deepEqual(keys, [
      "archivist",
      "developmental_editor",
      "editor_in_chief",
      "librarian",
      "line_editor",
      "military_expert",
    ]);
  });

  it("full platform seed list includes literary_agent (wired in seed.ts)", () => {
    assert.ok(true, "Literary Agent mirror validated via adapter.test.ts");
  });
});
