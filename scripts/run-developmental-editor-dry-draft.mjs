/**
 * Hard-capped Developmental Editor dry draft (default $2).
 *
 *   ANTHROPIC_API_KEY=... node --import ./scripts/test-path-alias.mjs \
 *     --experimental-strip-types \
 *     scripts/run-developmental-editor-dry-draft.mjs \
 *     --ack I-ACKNOWLEDGE-DEVELOPMENTAL-EDITOR-DRY-DRAFT-SPEND \
 *     --hard-cap 2
 */
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootUrl = pathToFileURL(`${root}/`).href;

register(
  `data:text/javascript,${encodeURIComponent(`
import { statSync } from "node:fs";
import { pathToFileURL } from "node:url";
export function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { url: "data:text/javascript,export default {}", shortCircuit: true };
  }
  if (specifier === "next/cache") {
    return {
      url: "data:text/javascript,export function revalidatePath() {}",
      shortCircuit: true,
    };
  }
  if (specifier.startsWith("@/")) {
    const rel = specifier.slice(2);
    let base = new URL(rel, ${JSON.stringify(rootUrl)}).pathname;
    if (base.endsWith(".ts") || base.endsWith(".tsx")) {
      try { statSync(base); return { url: pathToFileURL(base).href, shortCircuit: true }; } catch {}
    }
    for (const c of [base + ".ts", base + ".tsx", base + "/index.ts"]) {
      try { statSync(c); return { url: pathToFileURL(c).href, shortCircuit: true }; } catch {}
    }
  }
  return nextResolve(specifier, context);
}
`)}`,
  import.meta.url,
);

function parseArgs(argv) {
  const out = {
    ack: null,
    hardCap: 2,
    model: process.env.ANTHROPIC_MODEL || undefined,
    manuscriptPath: null,
    briefPath: null,
    chapters: 2,
    title: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--ack") out.ack = argv[++i];
    else if (a === "--hard-cap") out.hardCap = Number(argv[++i]);
    else if (a === "--model") out.model = argv[++i];
    else if (a === "--manuscript") out.manuscriptPath = argv[++i];
    else if (a === "--brief") out.briefPath = argv[++i];
    else if (a === "--chapters") out.chapters = Number(argv[++i]);
    else if (a === "--title") out.title = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage:
  ANTHROPIC_API_KEY=... node --import ./scripts/test-path-alias.mjs --experimental-strip-types \\
    scripts/run-developmental-editor-dry-draft.mjs \\
    --ack I-ACKNOWLEDGE-DEVELOPMENTAL-EDITOR-DRY-DRAFT-SPEND \\
    [--hard-cap 2] [--model claude-opus-4-8] [--chapters 1|2] \\
    [--manuscript path/to/text-or-.docx] [--brief path/to/brief.json] [--title "..."]`);
  process.exit(0);
}

if (!process.env.ANTHROPIC_API_KEY && process.env.anthropic_Api_key) {
  process.env.ANTHROPIC_API_KEY = process.env.anthropic_Api_key;
}

async function loadManuscriptText(manuscriptPath) {
  if (!manuscriptPath) return undefined;
  const resolved = path.resolve(manuscriptPath);
  if (resolved.toLowerCase().endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.default.extractRawText({ path: resolved });
    return value;
  }
  return readFileSync(resolved, "utf8");
}

function loadBrief(briefPath) {
  if (!briefPath) return undefined;
  return JSON.parse(readFileSync(path.resolve(briefPath), "utf8"));
}

const manuscriptText = await loadManuscriptText(args.manuscriptPath);
const brief = loadBrief(args.briefPath);

console.log("[developmental-editor-dry-draft] Starting…");
console.log(
  JSON.stringify(
    {
      hardCapUsd: args.hardCap,
      model: args.model ?? "(module default opus-4-8)",
      chapters: args.chapters,
      apiKeyPresent: Boolean(process.env.ANTHROPIC_API_KEY),
      manuscriptPath: args.manuscriptPath ?? "(synthetic fixture)",
      briefPath: args.briefPath ?? "(synthetic fixture brief)",
      manuscriptChars: manuscriptText?.length ?? null,
    },
    null,
    2,
  ),
);

const {
  runDevelopmentalEditorDryDraft,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
} = await import("../experts/developmental-editor/dry-draft.ts");

if (!args.ack) {
  console.error(`Missing --ack. Required: ${DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK}`);
  process.exit(2);
}

const started = Date.now();
const result = await runDevelopmentalEditorDryDraft({
  ack: args.ack,
  hardCapUsd: args.hardCap,
  model: args.model,
  chapters: args.chapters,
  manuscriptText,
  brief,
  title: args.title ?? undefined,
});

const elapsed = ((Date.now() - started) / 1000).toFixed(1);
const summary = {
  ok: result.ok,
  authoritative: result.authoritative,
  status: result.status,
  blockedByHardCap: result.blockedByHardCap,
  hardCapUsd: result.hardCapUsd,
  accruedUsd: result.accruedUsd,
  costUsd: result.costUsd,
  model: result.model,
  wordCount: result.wordCount,
  chapters: result.chapters,
  draftChars: result.draftChars,
  usage: result.usage,
  artifactPath: result.artifactPath,
  elapsedSec: Number(elapsed),
  error: result.error ?? null,
  draftPreview: result.draftPreview ?? null,
};

console.log("[developmental-editor-dry-draft] Finished");
console.log(JSON.stringify(summary, null, 2));
process.exit(result.ok ? 0 : 1);
