/**
 * Live Line Editor enablement gates for Execute Expert.
 * Slice F certified/selectable flips must stay aligned; authoritative publish remains closed.
 * Non-authoritative draft DB publish uses publish_line_editor_review_draft.
 */

import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { lineEditorDefinitionV1 } from "@/lib/expert-registry/seed/line-editor.v1.ts";
import { lineEditorRuntimeDefinition } from "./runtime-definition.ts";

export class LineEditorLiveDisabledError extends Error {
  readonly code = "live_execution_not_wired" as const;
  constructor(message = "Live Line Editor execution is not enabled") {
    super(message);
    this.name = "LineEditorLiveDisabledError";
  }
}

export class LineEditorLiveHardCapError extends Error {
  readonly code = "hard_cap_exceeded" as const;
  readonly accruedUsd: number;
  readonly nextCallHighUsd: number;
  readonly hardCapUsd: number;
  constructor(args: {
    accruedUsd: number;
    nextCallHighUsd: number;
    hardCapUsd: number;
  }) {
    super(
      `Hard cap blocked Line Editor live call: accrued $${args.accruedUsd.toFixed(4)} + ` +
        `worst-case $${args.nextCallHighUsd.toFixed(4)} would exceed $${args.hardCapUsd.toFixed(2)}.`,
    );
    this.name = "LineEditorLiveHardCapError";
    this.accruedUsd = args.accruedUsd;
    this.nextCallHighUsd = args.nextCallHighUsd;
    this.hardCapUsd = args.hardCapUsd;
  }
}

export function lineEditorLiveGateSnapshot(): {
  runtime_enabled: boolean;
  registry_execution_wired: boolean;
  catalog_available: boolean;
  catalog_certified: boolean;
  catalog_selectable: boolean;
  authoritative_publish: false;
} {
  const catalog = getExpertCatalogEntry("line_editor");
  return {
    runtime_enabled: lineEditorRuntimeDefinition().enabled,
    registry_execution_wired: Boolean(
      lineEditorDefinitionV1().registry_metadata?.execution_wired,
    ),
    catalog_available: catalog?.availability === "available",
    catalog_certified: catalog?.certificationStatus === "certified",
    catalog_selectable: catalog?.selectionEnabled === true,
    authoritative_publish: false,
  };
}

export function lineEditorLiveDisableReasons(): string[] {
  const reasons: string[] = [];
  const gates = lineEditorLiveGateSnapshot();
  if (!gates.runtime_enabled) reasons.push("runtime enabled=false");
  if (!gates.registry_execution_wired) reasons.push("registry execution_wired=false");
  if (!gates.catalog_available) reasons.push("catalog not available");
  if (!gates.catalog_certified) reasons.push("catalog not certified");
  if (!gates.catalog_selectable) reasons.push("catalog selectionEnabled=false");
  return reasons;
}

export function isLineEditorLiveExecutionAllowed(): boolean {
  return lineEditorLiveDisableReasons().length === 0;
}

export function assertLineEditorLiveExecutionAllowed(args?: {
  allowUnwiredForTests?: boolean;
}): void {
  if (args?.allowUnwiredForTests) return;
  if (isLineEditorLiveExecutionAllowed()) return;
  throw new LineEditorLiveDisabledError(
    `Live Line Editor is disabled (${lineEditorLiveDisableReasons().join("; ")})`,
  );
}
