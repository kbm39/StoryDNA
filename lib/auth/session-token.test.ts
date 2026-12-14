import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionToken, newSessionPayload, verifySessionToken } from "./session-token.ts";

const secret = "test-secret-value";

test("a signed token round-trips", () => {
  const p = newSessionPayload("user-1", 3, 1_000_000_000_000);
  const t = createSessionToken(p, secret);
  assert.deepEqual(verifySessionToken(t, secret, 1_000_000_000_000), p);
});

test("tampering, wrong secret and expiry are rejected", () => {
  const p = newSessionPayload("user-1", 1, 1_000_000_000_000);
  const t = createSessionToken(p, secret);
  const forged = createSessionToken({ ...p, uid: "user-2" }, "other-secret");
  const [body] = t.split(".");
  const swapped = `${Buffer.from(JSON.stringify({ ...p, uid: "user-2" })).toString("base64url")}.${t.split(".")[1]}`;
  assert.equal(verifySessionToken(forged, secret), null);
  assert.equal(verifySessionToken(swapped, secret), null);
  assert.equal(verifySessionToken(`${body}.x`, secret), null);
  assert.equal(verifySessionToken(t, secret, (p.exp + 1) * 1000), null);
  assert.equal(verifySessionToken("", secret), null);
  assert.equal(verifySessionToken(t, ""), null);
});
