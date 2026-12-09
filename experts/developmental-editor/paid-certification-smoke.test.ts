import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
  executeDevelopmentalEditorPaidCertificationSmoke,
  preflightDevelopmentalEditorPaidCertificationSmoke,
} from "./paid-certification-smoke.ts";

describe("Developmental Editor paid certification smoke (unpaid preflight)", () => {
  it("preflight passes after Slice F certified enablement without executing paid", () => {
    const report = preflightDevelopmentalEditorPaidCertificationSmoke();
    assert.equal(report.ok, true, report.blockers.join("; "));
    assert.equal(report.mode, "preflight");
    assert.equal(report.paid_certification_executed, false);
    assert.equal(report.catalog_coming_soon, false);
    assert.equal(report.selection_disabled, false);
    assert.equal(report.runtime_disabled, false);
    assert.equal(report.execution_wired, true);
    assert.equal(report.excluded_from_production_bootstrap, false);
    assert.equal(report.hard_cap_usd, DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD);
    assert.equal(report.estimated_under_cap, true);
    assert.ok(report.free_cert_gates.length >= 5);
  });

  it("execute_paid fails closed without allow-env even with ACK", async () => {
    const previous = process.env[DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV];
    delete process.env[DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV];
    try {
      const result = await executeDevelopmentalEditorPaidCertificationSmoke({
        ack: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK,
        sessionId: "de-cert-smoke-test-session",
      });
      assert.equal(result.ok, false);
      assert.equal(result.paid_certification_executed, false);
      assert.match(result.error ?? "", /STORYDNA_ALLOW_DE_PAID_CERT_SMOKE/);
    } finally {
      if (previous === undefined) delete process.env[DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV];
      else process.env[DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV] = previous;
    }
  });

  it("execute_paid fails closed on wrong ACK", async () => {
    const result = await executeDevelopmentalEditorPaidCertificationSmoke({
      ack: "nope",
      sessionId: "de-cert-smoke-test-session",
      allowEnvConfirmed: true,
    });
    assert.equal(result.ok, false);
    assert.equal(result.paid_certification_executed, false);
    assert.match(result.error ?? "", /Missing spend acknowledgement/);
  });

  it("preflight rejects hard caps above the $2 dry-draft ceiling", () => {
    const report = preflightDevelopmentalEditorPaidCertificationSmoke({ hardCapUsd: 5 });
    assert.equal(report.ok, false);
    assert.ok(report.blockers.some((b) => /hardCapUsd must be > 0 and ≤ 2/.test(b)));
  });
});
