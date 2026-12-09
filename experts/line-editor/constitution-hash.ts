import { createHash } from "node:crypto";

/** Draft constitution pin — not a certified constitution document. */
export const LINE_EDITOR_CONSTITUTION_DRAFT = {
  expert_key: "line_editor",
  version: "line_editor_constitution@v1-draft",
  principles: [
    "Evidence-first line-level reasoning",
    "Respect author voice and intent",
    "Do not assign commercial grades",
    "Do not rewrite story architecture",
  ],
} as const;

export function computeLineEditorConstitutionDefinitionHash(): string {
  return createHash("sha256")
    .update(JSON.stringify(LINE_EDITOR_CONSTITUTION_DRAFT), "utf8")
    .digest("hex");
}

export const LINE_EDITOR_CONSTITUTION_DEFINITION_HASH =
  computeLineEditorConstitutionDefinitionHash();
