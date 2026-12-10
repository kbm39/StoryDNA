import type { ExpertCategory, ExpertDefinitionV1 } from "../types.ts";
import { archivistRegistryDefinitionV1 } from "@/experts/archivist/registry-definition.ts";
import { editorInChiefDefinitionV1 } from "./editor-in-chief.v1.ts";
import { developmentalEditorDefinitionV1 } from "./developmental-editor.v1.ts";
import { lineEditorDefinitionV1 } from "./line-editor.v1.ts";
import { militaryExpertRegistryDefinitionV1 } from "./military-expert-registry.v1.ts";
import { librarianRegistryDefinitionV1 } from "./librarian-registry.v1.ts";

export interface PlatformExpertSeedSpec {
  expertKey: string;
  displayName: string;
  category: ExpertCategory;
  department: string;
  definition: () => ExpertDefinitionV1;
}

/** Code-defined platform seeds safe to import in unit tests (no review-engine). */
export const PLATFORM_EXPERT_SEED_DEFINITIONS: PlatformExpertSeedSpec[] = [
  {
    expertKey: "editor_in_chief",
    displayName: "Editor-in-Chief",
    category: "editor_in_chief",
    department: "Editorial",
    definition: editorInChiefDefinitionV1,
  },
  {
    expertKey: "developmental_editor",
    displayName: "Developmental Editor",
    category: "developmental_editor",
    department: "Editorial",
    definition: developmentalEditorDefinitionV1,
  },
  {
    expertKey: "line_editor",
    displayName: "Line Editor",
    category: "line_editor",
    department: "Editorial",
    definition: lineEditorDefinitionV1,
  },
  {
    expertKey: "military_expert",
    displayName: "Military Expert",
    category: "military_expert",
    department: "Research",
    definition: militaryExpertRegistryDefinitionV1,
  },
  {
    expertKey: "librarian",
    displayName: "Librarian",
    category: "librarian",
    department: "Research",
    definition: librarianRegistryDefinitionV1,
  },
  {
    expertKey: "archivist",
    displayName: "Archivist",
    category: "archivist_continuity",
    department: "Editorial",
    definition: archivistRegistryDefinitionV1,
  },
];
