/**
 * Draft expert runtime loaders — validated but excluded from production bootstrap.
 */

import { archivistRuntimeDefinition } from "@/experts/archivist/runtime-definition.ts";
import { developmentalEditorRuntimeDefinition } from "@/experts/developmental-editor/runtime-definition.ts";
import { lineEditorRuntimeDefinition } from "@/experts/line-editor/runtime-definition.ts";
import { militaryExpertRuntimeDefinition } from "@/experts/military-expert/runtime-definition.ts";
import { librarianRuntimeDefinition } from "@/experts/librarian/runtime-definition.ts";
import { validateExpertRuntimeDefinition } from "../validate-runtime-definition.ts";
import type { ExpertRuntimeDefinition } from "../types.ts";

export function loadMilitaryExpertDraftRuntimeDefinition(): ExpertRuntimeDefinition {
  const definition = militaryExpertRuntimeDefinition();
  const validation = validateExpertRuntimeDefinition(definition);
  if (!validation.ok) {
    throw new Error(
      `Invalid Military Expert draft runtime definition: ${validation.errors.join("; ")}`,
    );
  }
  return definition;
}

export function loadLibrarianDraftRuntimeDefinition(): ExpertRuntimeDefinition {
  const definition = librarianRuntimeDefinition();
  const validation = validateExpertRuntimeDefinition(definition);
  if (!validation.ok) {
    throw new Error(
      `Invalid Librarian draft runtime definition: ${validation.errors.join("; ")}`,
    );
  }
  return definition;
}

export function loadArchivistDraftRuntimeDefinition(): ExpertRuntimeDefinition {
  const definition = archivistRuntimeDefinition();
  const validation = validateExpertRuntimeDefinition(definition);
  if (!validation.ok) {
    throw new Error(`Invalid Archivist draft runtime definition: ${validation.errors.join("; ")}`);
  }
  return definition;
}

export function loadDevelopmentalEditorDraftRuntimeDefinition(): ExpertRuntimeDefinition {
  const definition = developmentalEditorRuntimeDefinition();
  const validation = validateExpertRuntimeDefinition(definition);
  if (!validation.ok) {
    throw new Error(
      `Invalid Developmental Editor draft runtime definition: ${validation.errors.join("; ")}`,
    );
  }
  return definition;
}

export function loadLineEditorDraftRuntimeDefinition(): ExpertRuntimeDefinition {
  const definition = lineEditorRuntimeDefinition();
  const validation = validateExpertRuntimeDefinition(definition);
  if (!validation.ok) {
    throw new Error(
      `Invalid Line Editor draft runtime definition: ${validation.errors.join("; ")}`,
    );
  }
  return definition;
}
