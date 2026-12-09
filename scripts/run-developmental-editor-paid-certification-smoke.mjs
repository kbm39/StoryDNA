/**
 * Developmental Editor hard-capped certification smoke CLI.
 *
 * Default: unpaid --preflight-only (no Anthropic).
 * Paid: requires --execute-paid + ACK + session + STORYDNA_ALLOW_DE_PAID_CERT_SMOKE=1.
 *
 * Does not flip Coming Soon / selectionEnabled.
 */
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
    preflightOnly: true,
    executePaid: false,
    ack: null,
    sessionId: null,
    hardCap: 2,
    model: process.env.ANTHROPIC_MODEL || undefined,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--preflight-only") {
      out.preflightOnly = true;
      out.executePaid = false;
    } else if (a === "--execute-paid") {
      out.executePaid = true;
      out.preflightOnly = false;
    } else if (a === "--ack") out.ack = argv[++i];
    else if (a === "--session-id") out.sessionId = argv[++i];
    else if (a === "--hard-cap") out.hardCap = Number(argv[++i]);
    else if (a === "--model") out.model = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

const {
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV,
  preflightDevelopmentalEditorPaidCertificationSmoke,
  executeDevelopmentalEditorPaidCertificationSmoke,
} = await import("../experts/developmental-editor/paid-certification-smoke.ts");

if (args.help) {
  console.log(`Usage (default unpaid preflight):
  node --import ./scripts/test-path-alias.mjs --experimental-strip-types \\
    scripts/run-developmental-editor-paid-certification-smoke.mjs [--preflight-only]

Paid (report to Kevin before running; hard cap ≤$2):
  ANTHROPIC_API_KEY=... ${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV}=1 \\
    node --import ./scripts/test-path-alias.mjs --experimental-strip-types \\
    scripts/run-developmental-editor-paid-certification-smoke.mjs \\
    --execute-paid \\
    --ack ${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK} \\
    --session-id de-cert-smoke-YYYYMMDD-v1 \\
    [--hard-cap 2] [--model claude-opus-4-8]

Does not enable Expert Team selection.`);
  process.exit(0);
}

if (!process.env.ANTHROPIC_API_KEY && process.env.anthropic_Api_key) {
  process.env.ANTHROPIC_API_KEY = process.env.anthropic_Api_key;
}

if (args.executePaid) {
  console.error(
    "[de-paid-cert-smoke] Paid path selected — requires allow-env + ACK + session-id. " +
      "Do not run until Kevin has approved spend.",
  );
  if (!args.ack || !args.sessionId) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          refused: true,
          reason: "missing --ack and/or --session-id",
          requiredAck: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK,
          requiredEnv: `${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV}=1`,
        },
        null,
        2,
      ),
    );
    process.exit(2);
  }
  const result = await executeDevelopmentalEditorPaidCertificationSmoke({
    ack: args.ack,
    sessionId: args.sessionId,
    hardCapUsd: args.hardCap,
    model: args.model,
  });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 2);
}

const report = preflightDevelopmentalEditorPaidCertificationSmoke({
  hardCapUsd: args.hardCap,
  model: args.model,
});
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 2);
