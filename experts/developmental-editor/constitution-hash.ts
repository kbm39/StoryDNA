import { createHash } from "node:crypto";

/** Certified constitution pin for Slice F commercial enablement. */
export const DEVELOPMENTAL_EDITOR_CONSTITUTION_DRAFT = {
  expert_key: "developmental_editor",
  version: "developmental_editor_constitution@v1-certified",
  principles: [
    "Evidence-first structural reasoning",
    "Respect author intent",
    "Do not assign commercial grades",
    "Do not perform line-level copy editing",
  ],
} as const;

export function computeDevelopmentalEditorConstitutionDefinitionHash(): string {
  return createHash("sha256")
    .update(JSON.stringify(DEVELOPMENTAL_EDITOR_CONSTITUTION_DRAFT), "utf8")
    .digest("hex");
}

export const DEVELOPMENTAL_EDITOR_CONSTITUTION_DEFINITION_HASH =
  computeDevelopmentalEditorConstitutionDefinitionHash();
