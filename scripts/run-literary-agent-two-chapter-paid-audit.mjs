/**
 * Paid Literary Agent two-chapter audit under a hard USD cap (default $5).
 *
 *   ANTHROPIC_API_KEY=... node --import ./scripts/test-path-alias.mjs \
 *     --experimental-strip-types \
 *     scripts/run-literary-agent-two-chapter-paid-audit.mjs \
 *     --ack I-ACKNOWLEDGE-LITERARY-AGENT-TWO-CHAPTER-PAID-AUDIT-SPEND \
 *     --hard-cap 5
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
    hardCap: 5,
    model: process.env.ANTHROPIC_MODEL || undefined,
    includeRubric: true,
    manuscriptPath: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--ack") out.ack = argv[++i];
    else if (a === "--hard-cap") out.hardCap = Number(argv[++i]);
    else if (a === "--model") out.model = argv[++i];
    else if (a === "--memo-only") out.includeRubric = false;
    else if (a === "--manuscript") out.manuscriptPath = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage:
  ANTHROPIC_API_KEY=... node --import ./scripts/test-path-alias.mjs --experimental-strip-types \\
    scripts/run-literary-agent-two-chapter-paid-audit.mjs \\
    --ack I-ACKNOWLEDGE-LITERARY-AGENT-TWO-CHAPTER-PAID-AUDIT-SPEND \\
    [--hard-cap 5] [--model claude-opus-4-8] [--memo-only] \\
    [--manuscript path/to/text-or-.docx]`);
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

const manuscriptText = await loadManuscriptText(args.manuscriptPath);

console.log("[literary-agent-two-chapter] Starting paid audit…");
console.log(
  JSON.stringify(
    {
      hardCapUsd: args.hardCap,
      model: args.model ?? "(module default)",
      includeRubric: args.includeRubric,
      apiKeyPresent: Boolean(process.env.ANTHROPIC_API_KEY),
      manuscriptPath: args.manuscriptPath ?? "(synthetic fixture)",
      manuscriptChars: manuscriptText?.length ?? null,
    },
    null,
    2,
  ),
);

const { runLiteraryAgentTwoChapterPaidAudit, LITERARY_AGENT_TWO_CHAPTER_PAID_ACK } =
  await import("../experts/literary-agent/two-chapter-paid-audit.ts");

if (!args.ack) {
  console.error(
    `Missing --ack. Required: ${LITERARY_AGENT_TWO_CHAPTER_PAID_ACK}`,
  );
  process.exit(2);
}

const started = Date.now();
const result = await runLiteraryAgentTwoChapterPaidAudit({
  ack: args.ack,
  hardCapUsd: args.hardCap,
  model: args.model,
  includeRubric: args.includeRubric,
  manuscriptText,
});

const elapsed = ((Date.now() - started) / 1000).toFixed(1);
const summary = {
  ok: result.ok,
  blockedByHardCap: result.blockedByHardCap,
  hardCapUsd: result.hardCapUsd,
  accruedUsd: result.accruedUsd,
  totalRunCostUsd: result.costAccounting.totalRunCostUsd,
  costUsdKind: result.costAccounting.costUsdKind,
  model: result.model,
  wordCount: result.wordCount,
  chapters: result.chapters,
  memoChars: result.memoChars,
  rubricChars: result.rubricChars,
  calls: result.costAccounting.calls.map((c) => ({
    role: c.role,
    model: c.model,
    inputTokens: c.inputTokens,
    outputTokens: c.outputTokens,
    costUsd: c.costUsd,
    durationMs: c.durationMs,
  })),
  artifactPath: result.artifactPath,
  elapsedSec: Number(elapsed),
  error: result.error ?? null,
};

console.log("[literary-agent-two-chapter] Finished");
console.log(JSON.stringify(summary, null, 2));
process.exit(result.ok ? 0 : 1);
